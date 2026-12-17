import { expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { AllowlistMailer, GmailMailer, LogMailer, makeMailer } from "../src/email/mailer.js";

const mail = (to: string) => ({ to: [to], subject: "Your ticket", text: "", html: "" });
const env = { EMAIL_MODE: "gmail", SERVICE_ACCOUNT_EMAIL: "tickets-api@example.iam.gserviceaccount.com" };

it("staging emails only the allowed domain, marked as a test", async () => {
  expect(makeMailer(loadConfig({ ...env, EMAIL_ALLOWLIST: "@archangx.com" }))).toBeInstanceOf(AllowlistMailer);
  const real = new LogMailer(true), logged = new LogMailer(true);
  const m = new AllowlistMailer(real, logged, ["@archangx.com"]);
  await m.send(mail("a@archangx.com"));
  await m.send(mail("buyer@example.com"));
  expect(real.sent.map(x => [x.to[0], x.subject])).toEqual([["a@archangx.com", "[TEST] Your ticket"]]);
  expect(logged.sent.map(x => x.to[0])).toEqual(["buyer@example.com"]);
});

it("production has no list, so every buyer is emailed", () => {
  expect(makeMailer(loadConfig({ ...env, EMAIL_ALLOWLIST: "" }))).toBeInstanceOf(GmailMailer);
});
