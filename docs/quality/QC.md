# Quality control

This is the authoritative quality-control policy for gsm.dash. It applies to every pull request into the default
branch and to every release. Where it and a plan, a PR or a tool disagree, this document wins until it is changed by a
reviewed pull request.

## Requirements

- Requirements are GitHub issues with numbered acceptance criteria (`<issue>.<nn>`). Each issue's **Scope** says what
  is in and out.
- A change implements the full Scope of the issues it closes, and nothing beyond it. Behaviour no criterion covers is
  removed, or raised on the issue as a requirements question before it is built.
- Each issue names its business source in a `## Business source` section, by reference only: feedback IDs (FB-…),
  roadmap issues, business-requirement sections or dated decisions. Issues written before 17 November 2026 may rely on their
  parent roadmap issue. Behaviour without a business source is removed, or raised with the business owner before it is
  built. Tooling and QC issues cite the decision or policy that asks for them.
- A pull request closes only the issues it completes. An issue whose criteria or Scope changed after it was built
  stays open (`Refs #n`) until the pull request that implements the change closes it.
- Tests claimed as acceptance-criterion evidence must be named `<id>: … (#<issue>)`. Other regression and harness tests
  may remain untraced; they don't count as criterion evidence.
- Criteria, their kinds and their review status change only through `npm run criteria:sync` and
  `npm run criteria:review`.

## Roles

Records identify each reviewer, tester and approver by their public GitHub handle and their role, so independence and
sign-off can be established. A GitHub handle is not a personal name: this repository is public, so don't write
people's personal names, and write handles without `@` unless you mean to notify someone.

| Role | Who |
|---|---|
| Developer | Writes the change and its tests. |
| Code reviewer | Anyone but the developer. |
| Calculation reviewer | Someone who did not write the calculation under review. May also be the code reviewer. |
| Business owner | The stakeholders who set the requirements, through the people who collect their feedback. |
| UAT tester | A person assigned to an acceptance issue in the R wrapper's repository. Not the developer. |
| Release approver | Decides that a release meets this policy. |

## The four tracks

Every pull request states, for each track, whether it applies, and gives its evidence or the reason it doesn't apply.
"Not applicable" without a reason is not accepted.

### 1. Code review

**Applies to:** every pull request.

**Evidence, recorded in the pull request:**
- the reviewer confirms that the implementation and its tests satisfy the full Scope and every criterion of each issue
  the pull request closes, and add nothing outside them;
- every review finding has a recorded disposition: fixed (with the commit), or declined (with the reason);
- automated validation passes on the pull request's head: every in-scope criterion is approved and covered in each
  delivery mode it requires.

### 2. Independent calculation review

**Applies to:** any change to how the dashboard computes what it shows:
- pooling or summing site rows to a study or portfolio value;
- numerators and denominators, and which population a percentage is out of;
- snapshot selection, including "as of" dates;
- flag summaries;
- scaling and display rules, such as rates per 28 days, and rounding.

The dashboard derives no new metric logic: metric definitions belong to the metric pipeline.

**Evidence:**
- a calculation reviewer reviews the change and records sign-off in the pull request;
- the qualification evidence the criteria require exists: independent expectations in `test/qual/`, which share no
  code with `src/`, and the tests that compare the two.

### 3. Business UAT

**Applies to:** any change to what users see or can do.

**Evidence, recorded separately from technical UAT and linked from the pull request:**
- what was shared with the business owner (a build or prototype, and when);
- the feedback received, and where it is recorded;
- each item's disposition: changed, deferred or declined. Feedback that changes a requirement is written into the
  issue before it is built;
- **the acceptance decision:** the business owner, or a representative they designate, records that they accept the
  identified behaviour and the feedback dispositions, with their GitHub handle, the date and a reference to what they
  reviewed.

Collecting feedback alone leaves this track pending. So does any disposition, deferred or declined included, until the
acceptance decision covers it.

### 4. Technical UAT

**Recorded with the R wrapper, not in this repository.** Users get these reports through the R wrapper, the package
that bundles them and fills them with data. Its releases carry the technical UAT, as qcthat acceptance issues worked
through on the build it bundles.

**Evidence here:** the validation run, which the pull request links. It shows that each user-facing issue's automated
criteria pass in every delivery mode they require, holds the screenshots for its visual criteria, and identifies the
build by its commit, example data and file hashes. No acceptance issues are opened in this repository, and a gsm.dash
release doesn't wait for technical UAT.

## Releases

A release candidate is approved only when:
- every issue in it (every issue closed as completed since the previous release) has completed each of tracks 1
  to 3 that applies to it, including a recorded business acceptance decision where business UAT applies;
- its evidence covers the released behaviour and the released build: a passing validation run on the release commit;
- every reassessment below has been recorded.

Each release carries its qualification report: the traceability matrix, the validation run's record and environment,
and the acceptance records. They are attached to the GitHub release, with the whole validation run.

### Release 1.0.0

Decided 21 December 2026: release 1.0.0, the first release, is made with code review and automated validation complete
for every issue in it, and a passing validation run on the release commit. Three things are deferred to 2027:
- independent calculation review (track 2);
- business UAT, and with it the acceptance of the visual criteria (track 3);
- the release approver's decision.

Until they are recorded, the release's notes say that they are open. The release carries its validation run and
traceability matrix without acceptance records, and the release workflow, which needs those records, doesn't publish
its reports. When they are recorded they are attached to the 1.0.0 release, with a reassessment of anything that has
changed since. This exception covers release 1.0.0 only.

## What invalidates earlier acceptance

A material change after acceptance needs an explicit reassessment, recorded where the acceptance was recorded. Either
the affected checks are run again, or the record states why the earlier acceptance still holds. Material changes
include:
- a change to an accepted issue's criteria or Scope (this also reopens the criteria's review);
- a change to accepted behaviour, including its look where a check covers it;
- a change to a calculation that has been reviewed;
- a change to the example data that alters a value a check states.

Changes to tests, documentation or tooling alone don't need a reassessment, unless they change what a check relies on.

## What tooling enforces today

- **Validation gate** (`validation/run.js`, in CI on every pull request): each in-scope criterion is approved, traced
  and passing in every delivery mode it requires, and the issues' text matches the approved baseline. CI runs the
  browser tests in three parallel jobs, each on its own build, and the unit tests in a fourth beside them, whose
  environment the run records; the job that gates the run checks that they all tested its commit, and the browser
  jobs its data and build, records each job's environment, and merges their results into the one run.
- **Release gate** (`validation/release.js`): the release run's provenance, its files' hashes, and acceptance of its
  visual criteria against that run's own screenshots. Only then does the Pages workflow attach the run's evidence to
  the release and publish its reports.

Tooling doesn't yet record or check tracks 2 and 3. Until it does, the people responsible record them in the pull
request and the issues, and the release approver checks them.
