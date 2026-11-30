import { clientAuthService } from "$api/services/client-auth-service";
import { browser } from "$app/environment";
import { buildAbility, hasAnyAdminPermission, type AppAbility } from "$lib/auth/permissions";
import { LS_KEYS } from "$lib/constants";
import type { UserRecord } from "$lib/types";
import { globalDialog } from "$state/dialog.svelte";

class AuthState {
  accessToken = $state<string | null>(null);
  hasGmailScope = $state(false);
  user = $state<UserRecord | null>(null);
  isRemembered = $state(false);
  redirectTo = $state<string | null>(null);
  initialized = $state(false);
  avatarUrl = $state<string | null>(null);
  authType = $state<"admin" | "resident" | null>(null);
  isInstanceAdmin = $state(false);

  get isAuthenticated(): boolean {
    return Boolean(this.user);
  }

  get userId(): string {
    return this.user?.id || "";
  }

  get displayNameLastFirst(): string {
    return this.user?.displayName || "";
  }

  get displayName(): string {
    return this.user?.displayNameFormal || "";
  }

  get preferredName(): string {
    return this.user?.metadata?.nickname || this.user?.firstName || "";
  }

  get permissions(): string[] {
    if (this.isInstanceAdmin) {
      return ["*"];
    }
    return Array.isArray(this.user?.permissions) ? this.user.permissions : [];
  }

  ability: AppAbility = $derived(buildAbility(this.permissions, this.userId));

  get canAdmin(): boolean {
    return this.isInstanceAdmin || hasAnyAdminPermission(this.permissions);
  }

  get isResident(): boolean {
    if (this.authType === "resident") {
      return true;
    }
    if (browser && window.location.pathname.startsWith("/resident")) {
      return true;
    }
    if (this.authType !== "admin") {
      return true;
    }
    return false;
  }

  constructor() {
    if (browser) {
      const savedUser = localStorage.getItem(LS_KEYS.USER);
      const remembered = localStorage.getItem(LS_KEYS.REMEMBER) === "true";

      if (remembered && savedUser) {
        try {
          this.user = JSON.parse(savedUser);
        } catch {
          this.user = null;
        }
        this.isRemembered = true;
        this.avatarUrl = localStorage.getItem(LS_KEYS.CACHED_PICTURE);
        this.authType = (localStorage.getItem(LS_KEYS.AUTH_TYPE) as "admin" | "resident") || null;
        this.isInstanceAdmin = localStorage.getItem(LS_KEYS.IS_ADMIN) === "true";
      }
      this.initialized = true;
    }
  }

  async fetchAvatarUrl() {
    if (!browser || this.avatarUrl || this.user?.avatarUrl === undefined) {
      return;
    }

    try {
      const response = await fetch(this.user.avatarUrl);
      const blob = await response.blob();
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64data = reader.result as string;
        this.avatarUrl = base64data;
        if (this.isRemembered) {
          localStorage.setItem(LS_KEYS.CACHED_PICTURE, base64data);
        }
      };
      reader.readAsDataURL(blob);
    } catch (e) {
      console.error("Failed to cache profile picture:", e);
    }
  }

  setSession(
    token: string,
    remember: boolean,
    user: UserRecord,
    type: "admin" | "resident",
    isInstanceAdmin: boolean = false,
    scope?: string
  ) {
    this.accessToken = token;
    this.hasGmailScope = Boolean(scope?.includes("gmail.send"));
    this.user = user;

    if (browser) {
      import("$utils/api-client").then(({ invalidateServerCache }) => {
        invalidateServerCache();
      });
    }

    this.isRemembered = remember;
    this.authType = type;
    this.isInstanceAdmin = isInstanceAdmin;

    if (browser && remember) {
      localStorage.setItem(LS_KEYS.USER, JSON.stringify(user));
      localStorage.setItem(LS_KEYS.REMEMBER, "true");
      localStorage.setItem(LS_KEYS.AUTH_TYPE, type);
      localStorage.setItem(LS_KEYS.IS_ADMIN, String(isInstanceAdmin));
      this.fetchAvatarUrl();
    }
  }

  signOut() {
    this.accessToken = null;
    this.hasGmailScope = false;
    this.user = null;
    this.isRemembered = false;

    if (browser) {
      fetch("/api/auth/token", { method: "DELETE" }).catch(() => {});
      import("$api/services/common").then(({ supabase }) => {
        if (supabase) {
          supabase.auth.signOut();
        }
      });
      import("$utils/api-client").then(({ invalidateServerCache }) => {
        invalidateServerCache();
      });
      localStorage.clear();
      this.avatarUrl = null;
      this.authType = null;
      this.isInstanceAdmin = false;
    }
  }

  signOutWithMessage(title: string, description: string) {
    this.signOut();
    globalDialog.show(title, description);
  }

  async signIn(): Promise<void> {
    return clientAuthService.signIn(this.redirectTo);
  }

  async authorizeGmail(): Promise<void> {
    const { accessToken, scope } = await clientAuthService.authorizeGmail(this.user?.email);
    this.accessToken = accessToken;
    this.hasGmailScope = scope.includes("gmail.send");
  }

  async handleCallback(rememberMe = true): Promise<boolean> {
    const success = await clientAuthService.handleCallback({
      accessToken: this.accessToken,
      authType: this.authType,
      redirectTo: this.redirectTo,
      rememberMe,
      onSession: (token, remember, user, type, isInstanceAdmin, scope) => {
        this.setSession(token, remember, user, type, isInstanceAdmin, scope);
      },
      onSignOut: () => {
        this.signOut();
      }
    });

    if (success) {
      this.redirectTo = null;
    }

    return success;
  }
}

export const auth = new AuthState();
