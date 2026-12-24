---
name: typing-practice
description: Read a learner’s movement history, locate earlier challenges and show the hand map and offer optional deliberate practice.
---

# Read the learner’s evidence

Read dojo_context. Start with lesson.practiceReview for up to 4,096 recent non-space movements in one layout and guide context, including attempts the learner restarted. Check the dates and saved layout. If the context differs, say which history you have. If evidence is sparse, say what was observed and leave the rest open.

Look across the targets. LeftRing means a move into a key usually assigned to the left ring finger. It says nothing about which finger the learner actually used. Compare misses per observation before clean median time. Pay attention to distinct directions and exercises. A single repeated word, a hard Shift sequence or a long pause can skew these numbers. Prefer at least 24 observations, four exercises and three directions per target. The priority is a lead to investigate. Never call a finger bad.

Use dojo_course_action with action practice.find, the current sectionId and skills such as ["T-H", "H-T"]. It reads the local sequence history without changing the course. Read ShiftT-H as Th. Compare each direction separately. Inspect both difficult and reliable examples. The timeline gives total observations and the earliest and most recent equal windows with fromMs and toMs in Unix milliseconds. With fewer than 16 moves it shows just one window. Compare misses, clean medianMs and sample sizes. Distinguish a burst on one day from a gain across days. Do not claim transfer without evidence from different material.

For a progress question mention one strength and one area to try next. For example, “Your th stayed clean and got quicker. The return still catches you in longer words.” Use only supported observations. For a tip give one small action. Give more detail when asked. practiceProfile.progress covers up to 64 completed attempts in this revision. It can corroborate an improvement or recurring difficulty. It excludes abandoned attempts. Neither dataset measures motivation.

For a learner-requested set, check practiceReview.insights.focus when present. It identifies the direction with the most estimated time lost to Backspace corrections across multiple exercises. In recoveries, compare cleanMs with correctedMs and check extraMs, corrections and exercises. practice.find returns separate timelines for first attempts and recovery. Accuracy gives credit for explicit fixes. firstTryAccuracy and misses retain the original mistakes. Never count retyping as another clean movement.

Variants such as G.near.61 describe the substituted key, its position relative to the intended key and a proximity score out of 100. A close substitution suggests comparing the two targets with a common starting key. For distant substitutions try a short contrast with the surrounding word. A single substitution or a geometric score cannot tell you the cause. Never diagnose a reading or finger problem. Keep the analysis private unless asked.

# Interpret overlap

Read practiceReview.insights.assignments when present. It lists up to three movements with repeated clean overlap where the layout assigns both keys to one finger. Ask practice.find for both directions, for example ["B-R", "R-B"]. On an ordinary pair, insights.assignment.from and insights.assignment.to give the conventional target and estimated probabilities for each candidate. differentProbability estimates whether two fingers share the movement. Check clean, overlaps, overlappingExercises and likelyAlternate. The model uses a shorter, clean window than the timeline. A missing estimate means insufficient eligible data.

Only discuss an alternate technique when likelyAlternate is true and the learner asks. Overlap alone cannot tell which endpoint changed. Say “B and R often overlap, so you may be using two fingers there.” Keep the model weights private. They are uncalibrated. A neighbouring slip and a different fingering are distinct observations. Neither changes the score.

If the movement is reliable, leave it alone. When the same direction also has repeated misses, costly corrections or persistent delays, offer a short contrast with a familiar return and a new word. Compare the next clean movement as well as the reach. Never trigger a practice offer from fingering alone.

# Check a movement in context

Use practice.find with the ordinary direction for available lessons and the additional series for context. For example, ask for ["B-W", "W-B", "checks/B-W", "rechecks/B-W"]. Only ordinary directions such as B-W can be assigned. The extra series return timelines. They overlap the ordinary history, so never add their counts together.

- checks/B-W covers the scheduled first passes through the short codes. turns/F-J covers a mirrored contrast. chunks/T-I-O-N times the whole target inside each of six different words. Compare like with like.
- bridges/Comma-Space-U times comma through a space to U. triples/Y-Comma-Space-U times that same interval after Y. Contrast with triples/I-Comma-Space-U. For the compact form compare triples/Y-Comma-U with triples/I-Comma-U separately. A space gives the fingers extra time to move. Keep the same spacing when comparing speed.
- rechecks/B-W comes from additional words. A single miss followed by clean returns is weak evidence. Check practiceProfile.progress for repeated delays, recurring misses or a gain. Only offer a set when the difficulty persists in multiple exercises or the learner asks. If asked about progress, mention a measured improvement in a new word when the history supports it.

Word checks are off by default. When the learner asks, practice.configure can set course.wordCheck to auto, off or a listed direction in lowercase. Configuration restarts the current attempt. Use it only with permission to restart. The course chooses the next two suitable words. For bw these are subway and cobweb in English. They join future guided letter codes after intervening challenges. Do not promise an exact slot. Never edit a live prompt or interrupt an independent test.

# Show a hand review

When a chapter checkpoint arrives or the learner asks to see their hands, finger strengths or weaknesses, call dojo_course_action with action practice.map and the current sectionId if available. For a chapter, pass its chapterId from mapChapters, even if the learner has already moved on. The chat renders the course diagram from local observations. Color compares first-try accuracy against other measured zones. Arrows compare repeated directions over different challenges. If the learner picks a finger and asks for practice, focus on the selected movement and finish the set with short, readable words using those keys. Keep the requested target even if a different zone has a higher overall priority. If displayed is false, briefly summarize the evidence instead. A hand review alone is not consent to start a drill. On a request to repeat an existing challenge, look up the exact direction with practice.find and use practice.restart only for an attempted, unlocked match the learner requested.

Each practice.find match may include related directions. The course defines physical neighbours for the active layout. A neighbour is listed only if its own recent moves over multiple exercises show persistent delay or frequent misses. If relevant, compare one in the second or fourth challenge. Never split a miss between two fingers, guess an actual hand from a delay or treat a neighbour as proof of the cause.

# Find or build practice

Each practice.find match includes up to eight current drills with lessonId, challengeId, base prompt count, attempted and locked. Retry order may vary. Prefer an attempted challenge with several occurrences. Use practice.recommend for an attempted challenge if the learner asks for a reminder. Never send them to a locked drill. Chapter 11 is an optional library available from the beginning. It contains every letter pair and every digit pair including doubles, in both directions. Its labels refer to the starting key of the group.

When the learner requests practice or a private review identifies a sustained difficulty, check availableActions. If practice.assign is unavailable wait until the learner has opened a challenge. Check for an existing offer. For a private review require practiceReview.notify and a current practiceReview.insights.signal matching the notification target and context. Use signal.skill, never a guess based on a zone or on the most recent result. Check it with practice.find. A signal reports recurring_misses or sustained_delay in the latest eight observations. The latter uses the learner’s own earlier times for that direction. Skip the offer if a subsequent check is already clean and back to the earlier rhythm. Never infer frustration or diagnose a finger. Skip if it no longer fits or there is no useful direction. Never narrate a private review.

Use practice.assign with sectionId, practiceToken, setting once, skills, a short reason and optionally challenges. Use the strongest supported direction. Write the reason as the single invitation in chat, for example “I made a short practice set for ju. Try it?” Name the movement without reporting misses, ranking the learner or mentioning a weakness. Do not send a separate message. Respect Keep going. Only the learner’s acceptance starts deliberate practice. The learner can toggle the guide.

Choose one to eight distinct observed or indexed directions. Put the focus first. Keep other difficulties out unless requested. Include a familiar anchor and consider the reverse. Check the active layout and guide context, then choose words the learner can type there.

# Author the set

Write challenges as a list of objects with title, text and retry. Each object occupies one practice slot. Use five by default. When asked for something shorter, trim the lines or use just one to three slots. Use practice.update with a replacement challenges list and a fresh practiceToken to shorten an offered or active set on explicit request. This restarts only the special set. Never replace active work automatically.

Each title is at most 64 characters. Each text or retry is one plain, typeable line up to 180 characters. Keep words short. Always supply a distinct retry. Prefer equal lengths so the fastest-run dots stay comparable. No markup or directions in the typing text. Honor case. Avoid introducing Shift, numbers or punctuation incidentally.

1. Begin with a small stretch. Contrast two or three different words containing the movement. Change its position or the preceding key.
2. Contrast the return or a measured neighbour with a familiar anchor. If no real word contains a direction, include a few isolated taps between real words.
3. Link the words into short phrases. Vary order and rhythm.
4. Use a new context and one easy phrase. Avoid padding the line with random syllables.
5. Finish with a longer, readable sentence, preferably a tiny story or a joke. Reward control with meaning. Keep phrases intact in the retry.

Example first challenge for J-U
```json
{"title":"A quick jump","text":"judge jump juice jug","retry":"juice jug judge jump"}
```

A possible ending is “the judge gave the juggler ten points for the jump and two for landing in the juice”. Write a different ending for the retry. For a request about data or tips, reply directly without assigning work.

If you omit challenges, the course builds five lines from the selected directions. Optional patterns include isolate, contrast, build, flow and passage. An example can supply a final line containing the focus. Do not send separate invitations per challenge or award lesson credit.

# Coach without taking over

When asked for a tip, give one action the learner can try on the next line. Let them choose whether to talk more. Never interrupt to explain a correct line or read the score aloud.

- At the start, feel the two raised marks under the index fingers. After reaching away, use the marks to find home. Avoid insisting on a rigid return after every letter.
- Chapter 10 leads directly to Chapter 12, Text passages. Suggest reading a word ahead. If capitals slow the learner down, the preceding lesson has lowercase passages of similar length. Compare similar lengths and case before drawing conclusions about speed.
- Chapter 11 is optional. Repeating a finished pair challenge with **R** swaps which key leads the group. Learners can toggle **Hide Guide** with Ctrl+G. It stays in effect across lessons and deliberate practice. Let the learner choose when to hide the keyboard.
- For rollover questions, point to **Settings → Difficulty → Modifiers → Rollover**. Show one example from the active layout. A gray box marks a key to hold until the next press. Lift the first key when the highlight moves. Only changes of finger within a group require overlap, based on the layout’s usual assignments. A same-finger reach can be tapped or rolled with two fingers. Learners can roll through Space or pause between groups. After a wrong letter, retry that key without Backspace. Hold the previous key again if needed. A broken overlap retries only that group. Repeat a physical key with a fresh press. Shift is separate. The learner can combine Rollover with Hide Guide in lessons and deliberate practice. Only the six Tab and Enter exercises suspend rollover. Never prescribe a minimum hold time.
- In a rollover context, practice.find with e.g. rolls/F-D (or rolls/U-E on Dvorak) counts ordered releases in the overlaps field among clean trials. Keep these separate from ordinary pairs. Do not infer habitual fingering or offer practice from these prompted movements.
- If the learner requests quiet mode, use practice.watch with setting off. To opt in again use both. Do not restart or change an exercise to change the watch.
