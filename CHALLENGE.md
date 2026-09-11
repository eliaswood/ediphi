# The Challenge

You have been assigned the task of building a Cost Modeling solution along with a Product Manager and Designer. Unfortunately, your PM and Designer have mysteriously disappeared and all attempts to locate them have come up empty. On the plus side, they left a variety of documents behind outlining the "why" behind this proposed feature, available here in the pm_notes folder. You also have a proof-of-concept (POC) that a Jr. Engineer tackled in an hour when they first started the project.

Your task: implement a v1 of Cost Modeling. You should implement everything listed under "Acceptance Criteria" in the product brief. Our expectation is that candidates take 2-4 hours on this. Use of AI tools like Claude, Codex, etc is not only allowed but, in fact, expected. You are also very welcome to use any and all 3rd party libraries that you find helpful.

See the README.md for details on the technical setup of this repo. You are expected to use React for your FE and Node for your BE, but beyond that you are welcome to change anything about the setup that you'd like. Just make sure to preserve the seed data defined in ./seed_data.json

# Submitting

In addition to the code itself we ask for a short explanatory video and some written notes.

**A video, about five minutes.** Record it however you like — [Loom](https://www.loom.com/),
an unlisted YouTube upload, a screen recording on a shared link. Cover:

- A quick tour of the finished project, including key UX choices you made and why you made the choice you did.
- How you leveraged AI, including where you did and did not find it helpful.

**Written notes, in SUBMISSION.md.** The file has headings waiting for you:

- Key decisions you made during this challenge (e.g. what scope you chose to include, data model shape, how you verified your work, etc).
- Open questions you would want to ask a PM/designer about if you could.
- What you would do next if you had more time.

1–3 bullet points under each heading is plenty.

Add the video link at the top of SUBMISSION.md, then package up your work:

```bash
npm run zip
```

That writes `ediphi-takehome.zip` next to this file, containing everything in the project
except `node_modules`, build output, and your local database. Email that archive back to
us. (You can pass a name if you'd like a different filename, e.g.
`npm run zip -- --name=ediphi-takehome-jane-doe`.)

This project is a git repo with a single "Initial state" commit, so feel free to commit
as you go. `npm run zip` picks up committed and uncommitted work alike, and the archive
includes your `.git` directory — we find commit history a useful window into how a
solution came together, but we're reading it for context, not grading you on it.

Please note:

- Whatever you record with, please share it so that anyone with the link can view it.
- We are not looking for an extremely polished video. No need to do 100 retakes.
- Aim for around five minutes. Being succinct is part of what we're looking at, and the written notes are there so you don't have to say everything out loud. That said, don't sweat going a little over.
- Why do we ask for this? Our Maker culture is highly collaborative. Our engineers are constantly recording Looms to discuss a PR review or technical proposal, seek guidance from Design, or specify business logic with Product — and writing the notes that go with them. This exercise simulates what it would be like to work at Ediphi.

# Grading

We will be grading submissions based on:

- **Product instincts** - Your ability to interpret Product requirements, pay attention to small interaction details, and empathize with users.
- **Technical skill** - Your ability to architect easy-to-understand data models/structures, validate your code's functionality, and leverage AI to build functionality quickly (while maintaining your own understanding—not just shipping AI slop).
- **Strong communication** - Your ability to clearly and succinctly explain your solution.
