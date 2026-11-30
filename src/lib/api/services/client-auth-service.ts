import { supabase } from "$api/services/common";
import { settingsService } from "$api/services/settings-service";
import { browser } from "$app/environment";
import { goto } from "$app/navigation";
import { PUBLIC_DB_PROVIDER, PUBLIC_GI_CLIENT_ID } from "$env/static/public";
import { hasAnyAdminPermission } from "$lib/auth/permissions";
import type { AuthExchangeResult, TokenExchangeResponse, UserRecord } from "$lib/types";
import { generatePKCEChallenge, generatePKCEVerifier } from "$utils/crypto";

/**
 * Initiates Google OAuth sign-in flow.
 */
export async function signIn(
  redirectTo?: string | null,
  extraScopes: string[] = [],
  loginHint?: string
): Promise<void> {
  if (!browser) {
    return;
  }

  const scopes = ["openid", "profile", "email", ...extraScopes].join(" ");

  const verifier = generatePKCEVerifier();
  sessionStorage.setItem("pkce_verifier", verifier);
  const challenge = await generatePKCEChallenge(verifier);

  const params = new URLSearchParams({
    client_id: PUBLIC_GI_CLIENT_ID,
    redirect_uri: window.location.origin + "/sign-in",
    response_type: "code",
    scope: scopes,
    state: redirectTo || "",
    include_granted_scopes: "true",
    code_challenge: challenge,
    code_challenge_method: "S256"
  });
  if (loginHint) {
    params.set("login_hint", loginHint);
  }

  window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

/**
 * Exchanges auth code for tokens and validates with backend.
 */
async function exchangeAuthCode(): Promise<AuthExchangeResult | null> {
  if (!browser) {
    return null;
  }

  const urlParams = new URLSearchParams(window.location.search);
  const code = urlParams.get("code");
  const state = urlParams.get("state");

  if (!code) {
    return null;
  }

  const verifier = sessionStorage.getItem("pkce_verifier");
  if (!verifier) {
    throw new Error("Missing PKCE verifier");
  }

  const tokenResp = await fetch("/api/auth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code,
      code_verifier: verifier,
      redirect_uri: window.location.origin + "/sign-in"
    })
  });

  if (!tokenResp.ok) {
    const err = await tokenResp.json();
    throw new Error(err.error_description || "Token exchange failed");
  }

  const { tokenData, user, isInstanceAdmin, permissions } =
    (await tokenResp.json()) as TokenExchangeResponse;

  sessionStorage.removeItem("pkce_verifier");
  sessionStorage.removeItem("pkce_auth_type");

  const hasAdminAccess = isInstanceAdmin || hasAnyAdminPermission(permissions);
  const resolvedType: "admin" | "resident" = hasAdminAccess ? "admin" : "resident";
  let target = state || (hasAdminAccess ? "/admin" : "/resident");
  if (!hasAdminAccess && target.startsWith("/admin")) {
    target = "/resident";
  }

  return {
    tokenData,
    user,
    isInstanceAdmin,
    savedType: resolvedType,
    target
  };
}

export interface CallbackOptions {
  accessToken: string | null;
  authType: "admin" | "resident" | null;
  redirectTo: string | null;
  rememberMe?: boolean;
  onSession: (
    token: string,
    remember: boolean,
    user: UserRecord,
    type: "admin" | "resident",
    isInstanceAdmin: boolean,
    scope?: string
  ) => void;
  onSignOut: () => void;
}

/**
 * Handles OAuth callback workflow.
 */
export async function handleCallback(options: CallbackOptions): Promise<boolean> {
  if (!browser) {
    return false;
  }

  const { accessToken, authType, redirectTo, rememberMe = true, onSession, onSignOut } = options;

  if (accessToken && !window.location.search.includes("code=")) {
    const target = redirectTo || (authType === "admin" ? "/admin" : "/resident");
    await goto(target);
    return true;
  }

  const urlParams = new URLSearchParams(window.location.search);
  const code = urlParams.get("code");

  if (!code) {
    if (accessToken) {
      let target = redirectTo || (authType === "admin" ? "/admin" : "/resident");
      if (authType === "resident" && target.startsWith("/admin")) {
        target = "/resident";
      }
      await goto(target);
      return true;
    }
    return false;
  }

  const exchangeResult = await exchangeAuthCode();
  if (!exchangeResult) {
    return false;
  }

  const { tokenData, user, isInstanceAdmin, savedType, target: exchangeTarget } = exchangeResult;
  const { access_token: newAccessToken, id_token: idToken, scope } = tokenData;

  onSession(newAccessToken, rememberMe, user, savedType, isInstanceAdmin, scope);

  if (PUBLIC_DB_PROVIDER === "supabase") {
    if (!supabase || !idToken) {
      throw new Error("Supabase sign-in is not configured (missing Supabase client or ID token).");
    }
    const { error: sbErr } = await supabase.auth.signInWithIdToken({
      provider: "google",
      token: idToken
    });
    if (sbErr) {
      onSignOut();
      throw new Error(`Supabase sign-in failed: ${sbErr.message}`);
    }
  }

  if (savedType === "admin") {
    await settingsService.verifyAccess();
  }

  let finalTarget = redirectTo || exchangeTarget;
  if (savedType === "resident" && finalTarget.startsWith("/admin")) {
    finalTarget = "/resident";
  }
  await goto(finalTarget);
  return true;
}

export function loadGisScript(): Promise<void> {
  if (!browser) {
    return Promise.reject(new Error("Browser required"));
  }
  if ((window as any).google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Failed to load Google GIS")), {
        once: true
      });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google GIS"));
    document.head.appendChild(script);
  });
}

async function authorizeGmailPopup(
  loginHint?: string
): Promise<{ accessToken: string; scope: string }> {
  await loadGisScript();
  const oauth2 = (window as any).google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error("Google Identity Services unavailable");
  }
  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: PUBLIC_GI_CLIENT_ID,
      scope: "https://www.googleapis.com/auth/gmail.send",
      hint: loginHint,
      include_granted_scopes: true,
      callback: (resp: any) => {
        if (resp?.error) {
          reject(new Error(resp.error_description || resp.error));
          return;
        }
        if (!resp?.access_token) {
          reject(new Error("No access token returned"));
          return;
        }
        resolve({ accessToken: resp.access_token, scope: resp.scope || "" });
      },
      error_callback: (err: any) => {
        reject(new Error(err?.message || "Gmail authorization cancelled"));
      }
    });
    client.requestAccessToken();
  });
}

export const clientAuthService = {
  signIn(redirectTo?: string | null) {
    return signIn(redirectTo);
  },
  authorizeGmail(loginHint?: string) {
    return authorizeGmailPopup(loginHint);
  },
  handleCallback
};
