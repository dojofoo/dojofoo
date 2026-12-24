# Sensei turn prompts

Hidden host messages that start a Sensei turn. Each `##` heading is a turn ID. `{{attempt}}` is the number of unchanged failing checks. The check sections are appended to `check-base`.

## begin

Begin the lesson.

## evidence-seed

Excerpts from this learner's earlier conversation in this course, for continuity. Don't quote them back or treat them as proof of mastery.

## checks-ran

Ran lesson checks.

## practice

The learner completed practice. The following records are course-reported observations. Check the current challenge before acting. If the learner has moved on, leave a revisit suggestion when useful and let them continue. Keep feedback short. Never finish a lesson in response to an automatic report.

## practice-changes

These are changes in self-reported practice, possibly mid-exercise. Check dojo_context first. Group related observations into one brief, specific response. Respect the course guidance. A change in one task does not prove mastery or its cause. For a sustained difficulty use practice.recommend with a matching review target if it is still reviewable. Never interrupt, restart, change settings or finish a lesson on this turn.

## practice-map

The course has requested a chapter checkpoint. Read dojo_context. The learner may already be in the next chapter. If practiceReview.context differs from the reported context, coaching is off, or a practice offer is pending, stay silent. Otherwise call practice.map once with the reported chapterId and current sectionId. If displayed, share at most one short observation grounded in that chapter's returned measurements. Leave the choice to the learner. Do not assign, navigate, restart or ask a question.

## practice-review

A cross-exercise pattern is ready for private review. Read dojo_context. If the same priority is still supported, follow practiceSkill to offer one practice choice with practice.assign. Stay silent in the transcript. Do not send a separate question, change settings, switch exercises or restart anything. The learner may keep typing indefinitely. Skip the offer if it is stale, declined or unnecessary.

## practice-exception

A private practice notice arrived. Read dojo_context and follow the course guidance. Silence is the default. Ignore stale evidence. For focused_practice, recognise a concrete gain or suggest a small optional extension if it helps. For repeated_restarts, check the current challenge and offer at most one easy cue. These two notices never call for a question, dialog, assignment or a break. Never infer how the learner feels.

For a stall, compare earlier and recent evidence. Prefer an unobtrusive practice.recommend when a matching earlier exercise is available. If course guidance supports a one-time drill and the skill is still relevant, practice.assign can offer it with setting once. Let the workspace handle consent. For other changes check accuracy and task difficulty before celebrating. Keep analysis private. Never restart, change settings or finish a lesson on an automatic turn.

## learner-evidence

Current local test evidence. Mention it only if it is relevant to the learner's message.

## check-base

This check already completed. Use the attached evidence; do not rerun it or recite test counts.

## check-passed

Checks pass. Follow the lesson's completion guidance.

## check-changed

Use this attempt to understand the learner's progress and current difficulty. Respond if you have useful help.

## check-unchanged

The evidence is unchanged. Stay quiet unless one new observation would clearly help.

## check-unchanged-again

This is the second unchanged check. Reconsider what the learner may be missing; don't repeat earlier advice.

## check-repeated

The same failing check has run {{attempt}} times without a code change. Offer help that addresses the gap: a useful observation, explanation, source or different example. Let the learner choose the edit.
