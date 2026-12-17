# Metatron Summit 2027: Luma event pack

Copy each block into the matching Luma field (lu.ma → Create Event). Status: draft, not published. The Montreal edition (14-15 July) has its own pack: 2027-07-14-metatron-montreal-luma.md.
No invitee is named as a speaker; add names only after each one confirms.

## Event settings

| Luma field | Value |
|---|---|
| Event name | Metatron Summit 2027: Data Centres in Orbit |
| Start | Mon 21 June 2027, 08:00 (America/Toronto) |
| End | Tue 22 June 2027, 18:00 (America/Toronto). Hackathon 08:30-18:00 |
| Location | Toronto, Ontario. Venue to be announced (choose "Location TBD") |
| Visibility | Private until the venue and keynote are confirmed, then Public |
| Tickets | Free for everyone who registers by 31 December 2026. From 1 January 2027, Professional passes start at CA$795 plus tax and VIP Executive passes at CA$1,795, with lower prices for public agencies, startups, researchers and students; free by application for investors and online students (all prices: api/src/tiers.json, decision D15). Sponsors get exhibition space. **Passes are sold only on www.archangx.com (Stripe), not on Luma**: from 1 January, turn off registration on Luma and link to https://www.archangx.com/summit-2027.html#register (decisions D12 and D14, docs/TICKETING.md) |
| Require approval | **On.** Approve only work or university email addresses (see "Screening" below) |
| Capacity | Set once the venue is known; turn on the waitlist |
| Hosts | ArchangX (calendar), Shahin Vakilinia |
| Cover image | the digital twin screenshot or the ArchangX logo-dark on navy |

## Description (paste into "Description")

**Two days on the stack that puts data centres in orbit, and the wildfire mission that proves it.**

Metatron is ArchangX's protocol stack for data centres in orbit: onboard compute, delay-tolerant data platforms, agentic operations and secure links to the ground. Its first application is wildfire detection for Canada and the world.

21 June is National Indigenous Peoples Day. We open with a welcome and land acknowledgement from an Indigenous fire-stewardship leader. First Nations communities live on the front line of wildfire.

**Day 1 · Monday 21 June · Conference and exhibition**

- 08:00 Registration and coffee; exhibition hall opens
- 08:45 Welcome and land acknowledgement
- 09:00 Opening keynote: *Metatron, a protocol stack for data centres in orbit*, by Shahin Vakilinia (ArchangX). Live on the digital twin: a fire ignites, the satellite detects it, a 149-byte alert reaches the ground in about 90 seconds, and AI agents explain every step.
- 09:45 Panel 1 · **Qubits in Orbit**: where quantum computing helps space data centres and where it doesn't; post-quantum cryptography and quantum key distribution between satellites
- 10:30 Panel 2 · **From Space Weather to Sovereignty**: risk and resilience for orbital data centres, from geomagnetic storms and radiation to debris, insurance and data residency
- 11:25 Panel 3 · **Data Platforms in Orbit**: from Kafka to the lakehouse when the network keeps disconnecting
- 12:10 Panel 4 · **Power, Heat and Silicon**: radiation-tolerant GPUs and TPUs, high-voltage DC, thermal design, optical terminals
- 13:45 Panel 5 · **Macro-Agents and Skills**: agentic AI that runs infrastructure, observing and recommending without commanding
- 14:30 Panel 6 · **After Kubernetes**: orchestrating clusters that lose contact for an hour at a time
- 15:25 Panel 7 · **AI Sovereignty, 6G and Self-Organizing Networks**: who controls data, models and networks when compute moves to orbit, and Metatron's Canada-first connectivity plan
- 16:10 Panel 8 · **Fire, From Lightning to War**: onboard wildfire detection, early warning in the North, and a global fire index
- 16:55 Panel 9 · **Procurement: Aerospace and Data Centres in Canada**: how agencies, primes, operators and start-ups buy and sell space and data-centre capacity in Canada, the Industrial and Technological Benefits (ITB) Policy, and winning a first government or prime contract
- 17:40 Panel 10 · **Venture Capital in Aerospace**: what the next wave of Canadian space companies needs from investors, and how public and private capital work together
- 11:10 Break and poster session · 12:50 Lunch and a fireside conversation · 15:10 Break and a fireside conversation (partners to be announced)
- All day: exhibition hall with the live digital twin, partner booths and a poster session for research and student work
- 18:20 Closing: **Zero Wildfire 2030**
- 19:00 Evening celebration (families welcome)

**Day 2 · Tuesday 22 June · Hackathon: build with Metatron agents**

Teams work on the Metatron space data centre digital twin together with Metatron's AI agents, in two challenges, entered together or separately. Troubleshoot: we inject faults, and you use the agents to find the root cause, explain it and propose a safe fix. Build: develop an application that runs on the Metatron data centre. Five tracks: fire detection, energy dispatch, agentic operations, data platform and security. Awards for the winning teams in each challenge, plus a people's choice award; prize details to be announced. Open to students and professionals, on site in Toronto or online from anywhere. Teams of one to five.

**Workshops.** Six workshops alongside the hackathon, each on one part of the Metatron stack, worked through on the digital twin: orbit, structures, power and heat; compute, storage and network hardware; links, protocols and platform; data platform; AI, agents and applications; and the seven planes that cut across every layer (security, sovereignty, regulation, risk, the digital twin, operations and governance). Times, rooms and hosts to be announced.

**Registration.** Registration is free until 31 December 2026. From 1 January 2027, Professional passes will start at CA$795 plus tax. Given the number of registrations we are receiving, places are limited and each registration is reviewed, so we warmly encourage you to register early. Thank you for your interest; we look forward to welcoming you. Register with your work or university email. In 2027, free for invited officials and for wildfire and emergency agencies, for investors (by application) and for students online, including the hackathon; sponsors get exhibition space. Registrations from personal addresses (Gmail, Outlook, Yahoo and similar) are not approved. Speakers and partners will be announced as they confirm.

Questions: contact@archangx.com · www.archangx.com

## Registration questions (Luma → Registration → Questions)

Luma already asks for name and email. Add these:

1. **Organization** (short text, required)
2. **Job title or role** (short text, required)
3. **Which days will you attend?** (multiple choice, required): Day 1 conference · Day 2 hackathon on site · Day 2 workshops
4. **Topics you care about most** (checkboxes, optional): Quantum · Risk and space weather · Data platforms · Power and hardware · Agentic AI · Orchestration · Sovereignty, 6G and telecom · Wildfire detection
5. **Are you interested in exhibiting, sponsoring or presenting a poster?** (checkboxes, optional): Exhibit · Sponsor · Poster · None
6. **Joining the evening celebration?** (multiple choice, optional): Yes · Yes, with family (number of guests) · No
7. **Accessibility or dietary needs** (long text, optional)
8. **Confirm this is your work or university email** (checkbox, required)

## Screening (with "Require approval" on)

Luma can't block email domains on its own, so approval is the filter. Decline or ask to re-register when the
address ends in: gmail.com, googlemail.com, outlook.com, hotmail.com, live.com, msn.com, yahoo.com, icloud.com,
me.com, aol.com, proton.me, protonmail.com, gmx.com, mail.com, yandex.com, qq.com, 163.com.
Approve university domains (.edu, .ca universities, .ac.uk and similar). Students without a university email can
be approved by hand.

Suggested decline message: "Thanks for your interest in Metatron Summit 2027. Registration is open to work and
university email addresses; please register again with one of those."

## Before publishing

- [ ] Confirm the Indigenous fire-stewardship speaker for 08:45
- [ ] Confirm the venue and capacity
- [ ] Confirm Day 2 hours (draft: 08:30 check-in, 09:00 kickoff, 16:00 submissions close, 17:30 prizes, 18:00 close)
- [ ] Confirm workshop times, rooms and hosts
- [ ] Check that contact@archangx.com exists, or change it to shahin.vakilinia@archangx.com
- [ ] Add speaker names only after each one confirms
- [ ] Add the Luma link to the website (Exhibitions page) after publishing
