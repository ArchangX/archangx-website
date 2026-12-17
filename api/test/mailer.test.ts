import { expect, it } from "vitest";
import { AllowlistMailer, LogMailer } from "../src/email/mailer.js";

const mail = (to: string) => ({ to: [to], subject: "Your ticket", text: "", html: "" });

it("staging emails only allowed addresses, marked as a test", async () => {
  const real = new LogMailer(true), logged = new LogMailer(true);
  const m = new AllowlistMailer(real, logged, ["@archangx.com"]);
  await m.send(mail("a@archangx.com"));
  await m.send(mail("buyer@example.com"));
  expect(real.sent.map(x => [x.to[0], x.subject])).toEqual([["a@archangx.com", "[TEST] Your ticket"]]);
  expect(logged.sent.map(x => x.to[0])).toEqual(["buyer@example.com"]);
});

it('"*" emails every buyer at the address they entered, still marked as a test', async () => {
  const real = new LogMailer(true), logged = new LogMailer(true);
  await new AllowlistMailer(real, logged, ["*"]).send(mail("buyer@example.com"));
  expect(real.sent.map(x => [x.to[0], x.subject])).toEqual([["buyer@example.com", "[TEST] Your ticket"]]);
  expect(logged.sent).toEqual([]);
});
