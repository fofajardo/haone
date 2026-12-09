# Funding Guidelines for Team Members

Project funds are distributed to development team members in proportion to the work each person delivered, measured in feature points rather than hours, commit counts, or lines of code. Non-code work such as data migration, QA, design, documentation, and user testing earns points on the same terms as code.

## Process

The project maintainer prepares a shared sheet listing every feature, module, or task delivered during the funding period, with one item per row. Each row is sized as small, medium, or large (1, 2, or 3 points according to the sizing guide below), and its points go to whoever did the work. When several people contributed to a row, they split its points between them.

The sheet is shared with the team before the review meeting so members have time to check it. Once the points are final, the value of one point is calculated by dividing the fund by the total number of points. Each member receives their points multiplied by that value, so the full fund is always paid out regardless of the total point count.

The final points and amounts are then published and signed by every member.

## Sizing Guide

| Size  | Points | Typical scope                                                                                                      |
| ----- | ------ | ------------------------------------------------------------------------------------------------------------------ |
| **S** | 1      | Bug fix, small UI tweak, lint or config setup, or a short documentation update.                                    |
| **M** | 2      | New page or feature with database and UI work, or testing a full module.                                           |
| **L** | 3      | Big feature touching multiple parts of the app (like auth or permissions), data migration, or major schema change. |

The scale stops at large. Work bigger than that is split into multiple rows instead of given a larger size. Rows are sized by scope rather than time spent. Follow-up changes to a member's own feature are counted within that feature's row, while maintenance or bug-fix sweeps across other people's work can be listed separately.

## Splitting Shared Work

Points on a shared row are divided according to each contributor's approximate share of the work, in whole or half points. The contributors on a row agree on the split among themselves first. If they cannot agree, the points are split evenly.

## Example

Suppose the fund is 10,000 PHP and the team has 10 members, labeled A through J, who delivered the following work.

| Item                                       | Size  | Points   |
| ------------------------------------------ | ----- | -------- |
| PBAC with presets (#25)                    | L (3) | A 3      |
| Redesign admin transaction pages (#32)     | L (3) | A 2, B 1 |
| Configurable payment types (#27)           | M (2) | B 2      |
| Device registration and tracking (#33)     | L (3) | C 3      |
| Multi-machine laundry reservations (#10)   | M (2) | D 2      |
| Setup ESLint (#15)                         | S (1) | E 1      |
| Laundry slot swapping (#21)                | M (2) | E 1, F 1 |
| Print UI for payment requests (#9)         | M (2) | G 2      |
| Email support for announcements (#3)       | M (2) | H 1, I 1 |
| Fix non-active term journal balances (#34) | S (1) | I 1      |
| Filtered attendance list generation (#20)  | M (2) | J 2      |
| **Total**                                  |       | **23**   |

The sheet totals 23 points, making one point worth 10,000 ÷ 23, or about 434.78 PHP.

| Member    | Points | Pay        |
| --------- | ------ | ---------- |
| A         | 5      | 2,179      |
| B         | 3      | 1,304      |
| C         | 3      | 1,304      |
| D         | 2      | 869        |
| E         | 2      | 869        |
| G         | 2      | 869        |
| I         | 2      | 869        |
| J         | 2      | 869        |
| F         | 1      | 434        |
| H         | 1      | 434        |
| **Total** | **23** | **10,000** |

Each amount is rounded down to the nearest peso, and the remainder goes to the member with the most points so the total matches the fund.

## Review Meeting

The team holds a review meeting before the end of the semester, or earlier if members agree. At the meeting, any member can object to a row's size or point split, and the team discusses each objection in turn. A row changes only if a majority of members agree. Once the meeting ends and every member signs the sheet, the amounts are final.

The signed sheet is the permanent record of the distribution. It lists the fund amount, the full item list with sizes and point splits, each member's points and final pay, and the date and signature of every member.
