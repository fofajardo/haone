import { addJournalEntries } from "$api/controllers/journal-controller";
import {
  addUser,
  fetchReservationsByUserId,
  fetchUsers,
  updateUser
} from "$api/controllers/resident-controller";
import { roomsService, type CurrRecord, type ReservationRow } from "$api/services/rooms-service";
import {
  FeeCode,
  ReservationType,
  TRANSACTION_TYPE_CONFIG,
  TransactionType,
  UserTag,
  type UserRecord
} from "$lib/types";
import { auth } from "$state/auth.svelte";
import { feeCodesState } from "$state/fee-codes.svelte";
import { roomsState } from "$state/rooms.svelte";
import { getLocalDateString } from "$utils/parsers";

export type { CurrRecord };

export interface SyncPreviewAction {
  type: "CREATE_USER" | "UPDATE_USER" | "CREATE_ACCOUNT" | "UPDATE_ACCOUNT" | "EVALUATE_ONLY";
  residentName: string;
  email: string;
  studentNo: string;
  college: string;
  program: string;
  room: string;
  bed: string;
  checkInDate: string;
  reservationType: string;
  details: string;
  warning?: string;
  from?: string;
  to?: string;
  currIndex?: number; // Position of the CURR record this action originated from (dedup only)
  // Payload for applying
  payload: any;
}

// Translate account type to user tag.
// XXX: keep this in sync with types.ts. This should probably be put
// somewhere else to avoid duplication.
export function getReservationTypeTag(reservationType: string, residentName: string): UserTag {
  switch (reservationType) {
    case ReservationType.STUDENT:
      return UserTag.STUDENT;
    case ReservationType.TRANSIENT:
      return UserTag.GUEST;
    case ReservationType.BOOTCAMP:
      return UserTag.BOOTCAMP;
    case ReservationType.ALUMNUS:
      return UserTag.ALUMNUS;
    case ReservationType.FACULTY:
      return UserTag.FACULTY;
    case ReservationType.STAFF:
      return UserTag.STAFF;
    case ReservationType.REPS:
      return UserTag.REPS;
    default:
      throw new Error(`Unknown reservation type: ${reservationType} for ${residentName}`);
  }
}

function createSyncAction(
  curr: CurrRecord,
  residentName: string,
  params: {
    type: SyncPreviewAction["type"];
    details: string;
    payload: any;
    email?: string;
    studentNo?: string;
    warning?: string;
    from?: string;
    to?: string;
  }
): SyncPreviewAction {
  return {
    type: params.type,
    residentName,
    email: params.email ?? curr.email,
    studentNo: params.studentNo ?? curr.studentNo,
    college: curr.college,
    program: curr.program,
    room: curr.room,
    bed: curr.bed,
    checkInDate: curr.checkInDate,
    reservationType: curr.reservationType || ReservationType.STUDENT,
    currIndex: curr.rowIndex,
    details: params.details,
    warning: params.warning,
    from: params.from,
    to: params.to,
    payload: params.payload
  };
}

export async function fetchCurrSheet(bypassCache = false): Promise<CurrRecord[]> {
  return roomsService.fetchCurrRecords(bypassCache);
}

export async function getSyncPreview(currentTermId: number): Promise<SyncPreviewAction[]> {
  const [currRecords, users, reservations] = await Promise.all([
    fetchCurrSheet(true),
    fetchUsers(true),
    roomsService.fetchReservations(true)
  ]);

  const userMapByStNo = new Map<string, UserRecord>();
  const userMapByEmail = new Map<string, UserRecord>();
  users.forEach((u) => {
    if (u.studentNo) {
      userMapByStNo.set(u.studentNo, u);
    }
    if (u.email) {
      userMapByEmail.set(u.email.toLowerCase(), u);
    }
  });

  // Map: residentId -> reservation
  const existingReservationMap = new Map<string, ReservationRow>();
  // Map: room-bed -> residentName
  const currentOccupancyMap = new Map<string, string>();

  reservations.forEach((res) => {
    if (res.termId === currentTermId) {
      existingReservationMap.set(res.residentId, res);

      if (res.room && res.bed) {
        const user = users.find((u) => u.id === res.residentId);
        const name = user ? `${user.lastName}, ${user.firstName}` : "Unknown";
        currentOccupancyMap.set(`${res.room}-${res.bed}`, name);
      }
    }
  });

  const plannedOccupancyMap = new Map<string, string>();
  const actions: SyncPreviewAction[] = [];
  // For tracking users planned to be created in this preview session
  const plannedUsersByStNo = new Map<string, string>();
  const plannedUsersByEmail = new Map<string, string>();

  for (const curr of currRecords) {
    if (curr.isEvaluated) continue;
    if (curr.termId !== currentTermId) continue;
    if (!curr.studentNo && !curr.email) continue;

    let user = userMapByStNo.get(curr.studentNo) || userMapByEmail.get(curr.email);
    let residentName =
      user && user.firstName.trim() !== "" && user.lastName.trim() !== ""
        ? `${user.lastName.toUpperCase()}, ${user.firstName.toUpperCase()}`
        : `${curr.lastName.toUpperCase()}, ${curr.firstName.toUpperCase()}`;

    const isEmptyRoomBed =
      !curr.room ||
      !curr.bed ||
      curr.room === "NONE" ||
      curr.bed === "NONE" ||
      curr.room === "N/A" ||
      curr.bed === "N/A";

    // Check if target room is valid/available
    const targetRoom = roomsState.config.find((r) => r.room_number === curr.room);
    let warning = "";
    if (!isEmptyRoomBed) {
      if (!targetRoom) {
        warning = `Room ${curr.room} not found in configuration.`;
      } else if (targetRoom.unavailable_reason) {
        warning = `Room ${curr.room} is marked as unavailable: ${targetRoom.unavailable_reason}`;
      } else if (curr.room && curr.bed) {
        const loc = `${curr.room}-${curr.bed}`;
        const occupant = currentOccupancyMap.get(loc);
        if (occupant && occupant !== residentName) {
          warning = `Bed ${loc} is currently occupied by ${occupant} in ${currentTermId}.`;
        } else if (plannedOccupancyMap.has(loc)) {
          warning = `Bed ${loc} is already assigned to ${plannedOccupancyMap.get(loc)} in this sync.`;
        } else {
          plannedOccupancyMap.set(loc, residentName);
        }
      }
    }

    if (!user) {
      // Check if we already planned to create this user
      let userId = plannedUsersByStNo.get(curr.studentNo) || plannedUsersByEmail.get(curr.email);

      if (!userId) {
        userId = crypto.randomUUID();
        plannedUsersByStNo.set(curr.studentNo, userId);
        plannedUsersByEmail.set(curr.email, userId);

        const reservationTypeTag = getReservationTypeTag(curr.reservationType, residentName);

        actions.push(
          createSyncAction(curr, residentName, {
            type: "CREATE_USER",
            details: `Create profile for ${curr.lastName.toUpperCase()}, ${curr.firstName.toUpperCase()}`,
            payload: {
              id: userId,
              email: curr.email,
              studentNo: curr.studentNo,
              college: curr.college,
              program: curr.program,
              firstName: curr.firstName.toUpperCase(),
              lastName: curr.lastName.toUpperCase(),
              tags: reservationTypeTag,
              suffix: curr.suffix || "",
              metadata:
                curr.nickname ||
                curr.livedFirstName ||
                curr.livedLastName ||
                curr.sex ||
                curr.gender
                  ? {
                      ...(curr.nickname ? { nickname: curr.nickname } : {}),
                      ...(curr.livedFirstName ? { lived_first_name: curr.livedFirstName } : {}),
                      ...(curr.livedLastName ? { lived_last_name: curr.livedLastName } : {}),
                      ...(curr.sex ? { sex: curr.sex } : {}),
                      ...(curr.gender ? { gender: curr.gender } : {})
                    }
                  : null
            }
          })
        );
      }

      if (isEmptyRoomBed) {
        actions.push(
          createSyncAction(curr, residentName, {
            type: "EVALUATE_ONLY",
            details: `Complete registration (No Room/Bed Assigned)`,
            to: "No Room/Bed Assigned",
            payload: null
          })
        );
      } else {
        // Always create account for new user found in CURR
        actions.push(
          createSyncAction(curr, residentName, {
            type: "CREATE_ACCOUNT",
            details: `Assign to`,
            to: `${curr.room}-${curr.bed}`,
            warning,
            payload: {
              residentId: userId,
              termId: currentTermId,
              room: curr.room,
              bed: curr.bed,
              checkInDate: curr.checkInDate,
              reservationType: curr.reservationType || ReservationType.STUDENT
            }
          })
        );
      }
    } else {
      // User exists, check for updates or bed assignments
      const colleges = (user.college || "")
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
      const programs = (user.program || "")
        .split(":")
        .map((p) => p.trim())
        .filter(Boolean);

      const lastCollege = colleges[colleges.length - 1] || "";
      const lastProgram = programs[programs.length - 1] || "";

      const currFirstName = (curr.firstName || "").trim().toUpperCase();
      const currLastName = (curr.lastName || "").trim().toUpperCase();
      const currStudentNo = (curr.studentNo || "").trim();

      const needsFirstName = !(user.firstName || "").trim() && Boolean(currFirstName);
      const needsLastName = !(user.lastName || "").trim() && Boolean(currLastName);
      const needsStudentNo = !(user.studentNo || "").trim() && Boolean(currStudentNo);
      const needsTags = !(user.tags || "").trim() && Boolean(curr.reservationType);

      const needsUpdate =
        needsFirstName ||
        needsLastName ||
        needsStudentNo ||
        needsTags ||
        curr.college !== lastCollege ||
        curr.program !== lastProgram ||
        (curr.suffix !== undefined && curr.suffix !== (user.suffix || "")) ||
        (Boolean(curr.nickname) && curr.nickname !== (user.metadata?.nickname || "")) ||
        (Boolean(curr.livedFirstName) &&
          curr.livedFirstName !== (user.metadata?.lived_first_name || "")) ||
        (Boolean(curr.livedLastName) &&
          curr.livedLastName !== (user.metadata?.lived_last_name || "")) ||
        (Boolean(curr.sex) && curr.sex !== (user.metadata?.sex || "")) ||
        (Boolean(curr.gender) && curr.gender !== (user.metadata?.gender || ""));
      if (needsUpdate) {
        const newColleges =
          curr.college && curr.college !== lastCollege ? [...colleges, curr.college] : colleges;
        const newPrograms =
          curr.program && curr.program !== lastProgram ? [...programs, curr.program] : programs;

        const updatePayload: Record<string, any> = {
          id: user.id,
          college: newColleges.join(","),
          program: newPrograms.join(":"),
          suffix: curr.suffix || "",
          ...(curr.nickname || curr.livedFirstName || curr.livedLastName || curr.sex || curr.gender
            ? {
                metadata: {
                  ...(user.metadata || {}),
                  ...(curr.nickname ? { nickname: curr.nickname } : {}),
                  ...(curr.livedFirstName ? { lived_first_name: curr.livedFirstName } : {}),
                  ...(curr.livedLastName ? { lived_last_name: curr.livedLastName } : {}),
                  ...(curr.sex ? { sex: curr.sex } : {}),
                  ...(curr.gender ? { gender: curr.gender } : {})
                }
              }
            : {})
        };
        if (needsFirstName) {
          updatePayload.firstName = currFirstName;
        }
        if (needsLastName) {
          updatePayload.lastName = currLastName;
        }
        if (needsStudentNo) {
          updatePayload.studentNo = currStudentNo;
        }
        if (needsTags) {
          updatePayload.tags = getReservationTypeTag(curr.reservationType, residentName);
        }

        const metaChanges: string[] = [];
        if (curr.nickname && curr.nickname !== (user.metadata?.nickname || "")) {
          metaChanges.push(`Nickname: ${curr.nickname}`);
        }
        if (
          (curr.livedFirstName &&
            curr.livedFirstName !== (user.metadata?.lived_first_name || "")) ||
          (curr.livedLastName && curr.livedLastName !== (user.metadata?.lived_last_name || ""))
        ) {
          metaChanges.push(
            `Lived Name: ${[curr.livedFirstName, curr.livedLastName].filter(Boolean).join(" ")}`
          );
        }
        if (curr.sex && curr.sex !== (user.metadata?.sex || "")) {
          metaChanges.push(`Sex: ${curr.sex}`);
        }
        if (curr.gender && curr.gender !== (user.metadata?.gender || "")) {
          metaChanges.push(`Gender: ${curr.gender}`);
        }

        actions.push(
          createSyncAction(curr, residentName, {
            type: "UPDATE_USER",
            email: user.email,
            studentNo: user.studentNo || currStudentNo,
            details:
              metaChanges.length > 0
                ? `Update profile (${metaChanges.join(", ")})`
                : `Update profile`,
            payload: updatePayload
          })
        );
      }

      // Check account update
      const existingRes = existingReservationMap.get(user.id);
      if (existingRes) {
        if (!isEmptyRoomBed && (existingRes.room !== curr.room || existingRes.bed !== curr.bed)) {
          const oldLoc =
            existingRes.room && existingRes.bed
              ? `${existingRes.room}-${existingRes.bed}`
              : "Unassigned";

          actions.push(
            createSyncAction(curr, residentName, {
              type: "UPDATE_ACCOUNT",
              email: user.email,
              studentNo: user.studentNo || currStudentNo,
              details: `Change bed`,
              from: oldLoc,
              to: `${curr.room}-${curr.bed}`,
              warning,
              payload: {
                reservationId: existingRes.id,
                room: curr.room,
                bed: curr.bed,
                checkInDate: curr.checkInDate
              }
            })
          );
        }
      } else {
        if (isEmptyRoomBed) {
          const hasUserAction = actions.some((a) => a.currIndex === curr.rowIndex);
          if (!hasUserAction) {
            actions.push(
              createSyncAction(curr, residentName, {
                type: "EVALUATE_ONLY",
                email: user.email,
                studentNo: user.studentNo || currStudentNo,
                details: `Complete registration (No Room/Bed Assigned)`,
                to: "No Room/Bed Assigned",
                payload: null
              })
            );
          }
        } else {
          actions.push(
            createSyncAction(curr, residentName, {
              type: "CREATE_ACCOUNT",
              email: user.email,
              studentNo: user.studentNo || currStudentNo,
              details: `New assignment`,
              to: `${curr.room}-${curr.bed}`,
              warning,
              payload: {
                residentId: user.id,
                termId: currentTermId,
                room: curr.room,
                bed: curr.bed,
                checkInDate: curr.checkInDate,
                reservationType: curr.reservationType || ReservationType.STUDENT
              }
            })
          );
        }
      }
    }
  }

  return actions;
}

export async function applySync(actions: SyncPreviewAction[], term: number | null) {
  const userCreations = actions.filter((a) => a.type === "CREATE_USER");
  const userUpdates = actions.filter((a) => a.type === "UPDATE_USER");
  const accountUpdates = actions.filter((a) => a.type === "UPDATE_ACCOUNT");
  const accountCreations = actions.filter((a) => a.type === "CREATE_ACCOUNT");

  // 1. Create Users
  for (const action of userCreations) {
    await addUser(action.payload);
  }

  // 2. Update Users
  for (const action of userUpdates) {
    const { id, ...data } = action.payload;
    await updateUser(id, data);
  }

  // 3. Update Reservations
  if (accountUpdates.length > 0) {
    await roomsService.updateReservations(
      accountUpdates.map((a) => ({
        id: a.payload.reservationId,
        room: a.payload.room,
        bed: a.payload.bed,
        checkInDate: a.payload.checkInDate
      }))
    );
  }

  // 4. Create Reservations
  if (accountCreations.length > 0) {
    const rows: ReservationRow[] = accountCreations.map((a) => ({
      id: crypto.randomUUID(),
      residentId: a.payload.residentId,
      termId: a.payload.termId,
      room: a.payload.room,
      bed: a.payload.bed,
      ceRefNo: "",
      ceIssued: "",
      ceLink: "",
      notes: "",
      issuerId: "",
      checkInDate: a.payload.checkInDate,
      type: a.payload.reservationType || ReservationType.STUDENT
    }));
    await roomsService.appendReservations(rows);
  }

  // 5. Mark CURR as Evaluated
  const evaluatedEntries = actions
    .filter((a) => a.currIndex !== undefined)
    .map((a) => ({
      email: (a.email || "").toLowerCase(),
      term,
      rowId: a.currIndex
    }))
    .filter((e, idx, arr) => arr.findIndex((x) => x.rowId === e.rowId) === idx);

  if (evaluatedEntries.length > 0) {
    await roomsService.markCurrEvaluated(evaluatedEntries);
  }

  return {
    usersCreated: userCreations.length,
    usersUpdated: userUpdates.length,
    accountsCreated: accountCreations.length,
    accountsUpdated: accountUpdates.length,
    evaluated: evaluatedEntries.length
  };
}

export async function declineRegistration(
  email: string,
  term: number | null,
  reason: string,
  rowId?: string | number
) {
  await roomsService.declineCurrRecord(email, term, reason, rowId);
}

export async function manualAssignBed(
  residentId: string,
  room: string,
  bed: string,
  termId: number
) {
  const reservations = await roomsService.fetchReservations();
  const existing = reservations.find((r) => r.residentId === residentId && r.termId === termId);

  if (existing) {
    await roomsService.updateReservationRoomBed(residentId, termId, room, bed);
  } else {
    await roomsService.addReservation({
      id: crypto.randomUUID(),
      residentId,
      termId: termId,
      room,
      bed,
      ceRefNo: "",
      ceIssued: "",
      ceLink: "",
      notes: "",
      issuerId: "",
      checkInDate: "",
      type: ReservationType.STUDENT
    });
  }
}

export async function manualDelistResident(
  residentId: string,
  termId: number,
  reason: "remove" | "early_checkout" | "transferred" | "deceased" | "loa",
  waiveBalance = false
) {
  const reservations = await roomsService.fetchReservations();
  const reservation = reservations.find((r) => r.residentId === residentId && r.termId === termId);

  if (!reservation) {
    throw new Error("Active reservation entry for resident not found in this term.");
  }

  if (reason === "remove") {
    await roomsService.deleteReservationRow(residentId, termId);
  } else {
    const currentBed = (reservation.bed || "").trim();

    let reasonText = "";
    if (reason === "early_checkout") {
      reasonText = "Early checkout";
    } else if (reason === "transferred") {
      reasonText = "Transferred to another residence hall";
    } else if (reason === "deceased") {
      reasonText = "Deceased";
      await updateUser(residentId, { tags: UserTag.DECEASED });
    } else if (reason === "loa") {
      reasonText = "Leave of Absence";
    }

    const updatedBed = `${currentBed} (${reasonText})`;
    await roomsService.updateReservationBed(residentId, termId, updatedBed);

    if (
      (reason === "early_checkout" ||
        reason === "loa" ||
        reason === "deceased" ||
        reason === "transferred") &&
      waiveBalance
    ) {
      const residents = await fetchReservationsByUserId(residentId, true);
      const resRecord = residents.find((r) => {
        return r.residentId === residentId && r.termId === termId;
      });
      if (resRecord && resRecord.bal > 0) {
        const pmtWaived = TRANSACTION_TYPE_CONFIG[TransactionType.WAIVED].val;

        let remainingToWaive = resRecord.bal;
        const waiveItems: { feeCode: FeeCode; value: number }[] = [];

        for (const code of feeCodesState.codes) {
          const cfg = feeCodesState.byCode[code];
          if (cfg.isMandatory) {
            const bal = resRecord.feeBalances?.[code]?.balance || 0;
            if (remainingToWaive > 0 && bal > 0) {
              const waiveAmt = Math.min(bal, remainingToWaive);
              waiveItems.push({ feeCode: code, value: waiveAmt });
              remainingToWaive -= waiveAmt;
            }
          } else if (remainingToWaive > 0) {
            waiveItems.push({ feeCode: code, value: remainingToWaive });
            remainingToWaive = 0;
          }
        }

        const dateStr = new Date()
          .toLocaleDateString("en-US", {
            month: "long",
            day: "numeric",
            year: "numeric"
          })
          .toUpperCase();
        let noteLabel = "";
        if (reason === "early_checkout") {
          noteLabel = `EARLY CHECKOUT (${dateStr})`;
        } else if (reason === "loa") {
          noteLabel = `LEAVE OF ABSENCE (${dateStr})`;
        } else if (reason === "deceased") {
          noteLabel = `DECEASED (${dateStr})`;
        } else if (reason === "transferred") {
          noteLabel = `TRANSFERRED TO ANOTHER RESIDENCE HALL (${dateStr})`;
        }

        const groupId = crypto.randomUUID();

        await addJournalEntries([
          {
            id: groupId,
            date: getLocalDateString(),
            creatorId: auth.userId,
            residentId: resRecord.residentId,
            items: waiveItems,
            amount: waiveItems.reduce((sum, item) => sum + item.value, 0),
            fundAccountId: "",
            termId: termId,
            type: pmtWaived,
            notes: noteLabel,
            notesPrivate: "",
            paymentReferences: null,
            receipt: {
              id: crypto.randomUUID(),
              groupId,
              dateIssued: null,
              receiptUrl: null
            },
            auditorId: null
          }
        ]);
      }
    }
  }
}
