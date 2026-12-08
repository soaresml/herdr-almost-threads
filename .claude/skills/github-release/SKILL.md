---
name: github-release
description: Prepare and publish a release of the threads layout. First run proposes the next version and drafts the GitHub release notes into a temp Markdown file for the user to review, then stops. Once the user approves, bumps the version, commits, pushes, tags and publishes the GitHub release. Use when the user asks to release, cut a version, tag, or write release notes for herdr-threads.
---

# Release the threads layout

A release covers the **threads layout only**: everything under `threads/` (its mods, layout,
theme, shared code), plus `install.ps1` and the README's layout sections. The stand-alone copies
at the repo's top (`threads-files/`, `threads-new/`) are mirrors and are not versioned separately.

The version lives in one place: `VERSION` in `threads/shared/version.js` (no "v"). The tag is
`v` + that version. The sidebar's update check reads GitHub's *latest release*, and the update
dialog shows the release body's list items as "What's new" (at most 6). So the notes' format
below matters.

Run in two phases. Never do phase 2 in the same turn as phase 1.

## Phase 1: propose (the user says nothing else)

1. Facts, no guessing:
   - Current version: `VERSION` in `threads/shared/version.js`.
   - Last tag: `git describe --tags --abbrev=0` (none: this is the first release; the version
     already in the file is the proposal).
   - What changed since it: `git log <tag>..HEAD --format='%h %s'` and
     `git diff --stat <tag>..HEAD -- threads install.ps1 README.md`. Read the diffs of anything
     whose effect on the user isn't clear from its message. Ignore changes outside the scope above.
   - Unpushed commits and a dirty tree: `git status -sb`. Mention them; they would ship.
   - Transition code: `git grep -n "TRANSITION(" -- "*.js"` (code kept only for old bots and older
     versions, each marked `TRANSITION(0.2): <what it keeps working>`). List every hit in the
     proposal file. When the version would be 0.2.0 or above, these must be removed first: stop
     and say which, instead of proposing. A 0.2.0 or later release says in its Update section
     that anyone on 0.1.3 or earlier updates to the last 0.1.x release first.
2. Propose the next version (semver, still 0.x):
   - New thing the user can see or do: minor (`0.1.3` -> `0.2.0`).
   - Only fixes and polish: patch (`0.1.0` -> `0.1.1`).
   - Anything that needs a step from the user beyond the usual update (a key rebound, a mod
     removed, a setting renamed): minor, and say so in the notes' Update section.
   - Nothing user-visible changed: say there is nothing to release and stop.
3. Draft the release in English (always, whatever language the conversation is in):
   - Title: `Threads <version>`.
   - Body, exactly these sections, leaving out an empty one:

     ```markdown
     ## What's new
     - <one line each, most important first>

     ## Fixes
     - <one line each>

     ## Update
     Click "Update to <version>" at the bottom of the sidebar and paste the message to your agent, or `git pull` and run `install.ps1` again.
     ```

   - Bullets: what the user sees or can now do, not how it was built. Under ~70 characters,
     no trailing period, no commit hashes. Herdr's words: space, tab, sub-agent, main agent
     (never project, thread, delegate, lead). Merge small related commits into one bullet.
     The first 6 bullets are what the update dialog shows: put the ones that matter there.
   - Each paragraph and each bullet on one line, never wrapped by hand: a GitHub release shows
     every line break as one.
4. Write it all to `<temp>/herdr-threads-release-v<version>.md`, where `<temp>` is the system
   temp folder (`$env:TEMP` on Windows, `/tmp` elsewhere). In this order:
   - **Proposed version** and one or two lines of why (major/minor/patch reasoning).
   - **Changes considered**: the commits, grouped by what the user notices.
   - **Release title** and **Release notes**: the exact body, in a fenced `markdown` block.
   - **What happens on approval**: the phase 2 steps with the real version filled in.
   The reasoning parts may be in the user's language; the title and notes stay English.
5. Tell the user the file's full path and stop. Don't edit the repo, commit, tag or push.

## Phase 2: publish (after the user approves)

The user's approval of the file is the permission to push, tag and publish this one release.
Re-read the temp file first: the user may have edited the version or the notes, and the file
wins over your memory of it.

1. Check: on `main`, the tree clean, `git fetch` and not behind `origin/main`, `gh auth status`
   OK, and the tag `v<version>` exists neither locally nor on GitHub
   (`git ls-remote --tags origin v<version>`), and for 0.2.0 or above `git grep -n "TRANSITION(" -- "*.js"`
   finds nothing. Any problem: stop and say what.
2. Set `VERSION` in `threads/shared/version.js`, keeping the file's encoding and CRLF line
   ends. Run `install.ps1 -Sync` (PowerShell) so every mod's copy matches; `git status` should
   show only `version.js` files changed (skip the commit if the version was already right).
3. Run the tests: `node tests/refs.test.mjs`. A failure: stop.
4. Commit: `chore: release v<version>` (one line, nothing else, no trailers). Push `main`.
5. Tag that commit: `git tag -a v<version> -m "Threads <version>"`, then
   `git push origin v<version>`.
6. Save the notes body (only the body, not the title) to a file and publish:
   `gh release create v<version> --title "Threads <version>" --notes-file <file> --verify-tag --latest`.
7. Verify: `gh release view v<version>`, and that
   `https://api.github.com/repos/Hon-Lu/herdr-threads/releases/latest` names `v<version>`.
8. Report the release URL.

Never force-push, never move, delete or reuse a tag, and never edit a published release's
version. A mistake in published notes: `gh release edit v<version> --notes-file <file>`, after
the user agrees.
