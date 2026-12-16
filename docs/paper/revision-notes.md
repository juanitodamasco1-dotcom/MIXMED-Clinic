# Paper revision notes

The revised paper follows the local working tree as of 15 December 2026. The original Google Doc has not been modified. Its previously retrieved text is retained in source-paper.txt as the source for this separate revision.

Technical revisions replace browser localStorage and MySQL runtime descriptions with two Next.js applications and a shared private PostgreSQL schema for Supabase. They distinguish ordinary staff from account managers, document current password recovery and audit controls, replace the notification-tracker table with users.last_seen_* timestamps, and identify unsupported chart editing, provider availability and scheduled reminders.

The data dictionary is derived from the PostgreSQL schema. New diagrams describe the current code and planned hosting arrangement. The PERT calculations use the original three-point estimates and dependencies, with day-zero forward/backward passes. The resulting schedule is an estimate, not a record of completed calendar work.

The source manuscript's literature-review paragraphs and original academic reference entries are retained. Their bibliographic accuracy has not been independently established by this system-documentation revision. In particular, the local-study citations should be checked against actual publications, and Torres et al. (2019) is cited in the source review without a complete reference entry. Do not treat retention as verification. Technical documentation and the source-code repository are listed separately as implementation references.

Local automated checks are reported separately from live Supabase, production Vercel, clinical UAT, penetration testing and performance validation. No claim of clinical benefit or regulatory certification is made.
