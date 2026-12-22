# Open tasks

What the December 2026 plan promised and the site does not do. Each item was checked against the code on 22 December 2026. The original plan, with every item marked done, is in `docs/archive/TASKS_2026-12.md`; its other items were not re-checked in full.

- [ ] **T7. Look up a place by ZIP code.** A place page exists for a congressional district. A ZIP code search answers "ZIP codes aren't searchable yet". This needs a published table that links ZIP codes to districts.
- [ ] **T17. ZIP codes in the search box.** Same gap as T7. Names, policy topics and most official ID numbers do work.
- [ ] **T10. Open comment deadlines in the activity feed.** The feed has no comment-period items and no days-left count. `comment_periods` is used only for its row count.
- [ ] **T6. Current members on a committee page, with the industries that donate to them.** `committee_assignments` is never read.
- [ ] **T3. Roll-call votes on a bill page.** `roll_call_votes` appears only in the list of joinable tables.
- [ ] **T11. How far past CBO forecasts were off.** The forecast-error table is never read.
- [ ] **T1 and T3. A "Staffer view" beside the plain-English view.** There is no such switch. Before building it, check it against the core concept in `docs/IA_STANDARD.md`: detail for researchers goes one click down on the same page.
