import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { bindings, defineConfig, defineWorker } from "cf/config";

/**
 * Cloudflare Workers config (vinext). See docs/DEPLOYMENT.md.
 *
 * NEXT_PUBLIC_* values are inlined at build time, so they only need to be set when building.
 * Everything else is read at runtime from Worker secrets (process.env, via nodejs_compat).
 *
 * Secrets are uploaded with `cf deploy --secrets-file .env.production`. Locally they come from
 * .env.local / .env. Only names declared here reach the Worker, so:
 *  - REQUIRED secrets are always declared (deploy fails without them).
 *  - OPTIONAL secrets are declared only when the env file or shell has a value. An integration whose
 *    keys are not set stays in mock mode, as in local development.
 */
const REQUIRED = ["SUPABASE_SERVICE_ROLE_KEY"] as const;

const OPTIONAL = [
  // Platform
  "INTEGRATIONS_MODE",
  "APP_ENCRYPTION_KEY",
  "PLATFORM_ROOT_DOMAIN",
  "PLATFORM_NAME",
  "PLATFORM_TIMEZONE",
  "CUSTOM_DOMAIN_CNAME_TARGET",
  "CF_SAAS_API_TOKEN",
  "CF_SAAS_ZONE_ID",
  "ERROR_WEBHOOK_URL",
  "INBOUND_EMAIL_DOMAIN",
  // AI
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_MODEL_FAST",
  "ANTHROPIC_MODEL_SMART",
  // Background jobs
  "INNGEST_EVENT_KEY",
  "INNGEST_SIGNING_KEY",
  // Messaging
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_DEFAULT_MESSAGING_SERVICE_SID",
  "TWILIO_WEBHOOK_BASE_URL",
  "RESEND_API_KEY",
  "RESEND_DEFAULT_FROM",
  "POSTMARK_INBOUND_WEBHOOK_SECRET",
  "META_APP_SECRET",
  "META_VERIFY_TOKEN",
  "META_PAGE_ACCESS_TOKEN",
  "GOOGLE_LEADS_WEBHOOK_KEY",
  // Google, weather
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REDIRECT_URI",
  "OPENWEATHER_API_KEY",
  // Money
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_CONNECT_WEBHOOK_SECRET",
  "STRIPE_PLATFORM_FEE_PERCENT",
  "QBO_CLIENT_ID",
  "QBO_CLIENT_SECRET",
  "QBO_REDIRECT_URI",
  "QBO_ENVIRONMENT",
] as const;

/**
 * Values from .env.production when it exists (a deploy), otherwise .env.local / .env (local dev),
 * with the shell's environment on top.
 */
function loadValues(): Record<string, string | undefined> {
  const files = existsSync(".env.production") ? [".env.production"] : [".env", ".env.local"].filter((f) => existsSync(f));
  const fromFiles = Object.assign({}, ...files.map((f) => parseEnv(readFileSync(f, "utf8"))));
  return { ...fromFiles, ...process.env };
}

const values = loadValues();

/**
 * Hostnames attached to the Worker as Workers Custom Domains (Cloudflare creates the DNS record and
 * the certificate, including for tenant hosts two levels deep). Only these hosts are touched, so
 * other sites on the same zone keep working. WORKER_DOMAINS is a comma-separated list; it defaults
 * to PLATFORM_ROOT_DOMAIN. Add a tenant's {slug}.{root} here to give it its own branded address.
 * It is config, not a secret, so it is not uploaded to the Worker.
 */
const domains = (values.WORKER_DOMAINS || values.PLATFORM_ROOT_DOMAIN || "")
  .split(",")
  .map((d) => d.trim().toLowerCase())
  .filter(Boolean);
const secrets = Object.fromEntries(
  [...REQUIRED, ...OPTIONAL.filter((name) => (values[name] ?? "").trim() !== "")].map((name) => [
    name,
    bindings.secret(),
  ]),
);

export default defineConfig({
  worker: defineWorker({
    name: "jobtraide",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["nodejs_compat"],
    observability: { enabled: true },
    ...(domains.length ? { domains } : {}),
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      ...secrets,
    },
  }),
});
