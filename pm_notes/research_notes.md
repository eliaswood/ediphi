# Cost Modeling — Discovery Notes

Notes from discovery interviews with precon estimators on how they cost model today, plus early
feedback on the prototype.

### Lindsey, Sr. Estimator at Humboldt Builders (ENR 22, build large residential complexes)

- What's your flow when cost modeling?
  - I find a few projects that are pretty similar to the one we're pricing. I'm aiming to have 2-4 projects that have data for each use group I care about. In a perfect world they all match every use group perfectly, but in practice that is rarely the case. Oh, and ideally I'm looking for ones with similar square footage. A 1M sqft apartment skyscraper doesn't have much in common with a 50k sqft apartment complex. This can be tricky, as we have dozens of benchmarked estimates to sift through.
  - Once I have them I look at the averages of their per sqft cost and use that as a starting point. Sometimes I'll realize that a particular number from a given benchmark is misleading, e.g. maybe we rolled a certain local fee into that bid package in a way that doesn't really apply to this project. In that case I'll manually update the value. Similarly, sometimes I'll eyeball the results and realize that a certain sort code's value is going to be X% higher for this project due to something similar so will override the cost model's average accordingly. Once I feel good about the numbers I do a pass where I convert specific numbers into a range (e.g. instead of $800k for Concrete I'll say something like $700–900k for Concrete, depending on our confidence). Then I export that into a PDF and email it to the owner ahead of our next meeting.
- What's most important to you about this view?
  - Speed. Excel has a lot of downsides, but on the plus side it is really good at letting me move fast via the keyboard.
- How could you picture this project going wrong?
  - These numbers need to be stable. I've had problems with other tools in the past where I open an estimate on a Monday and the total is $1.5M and then I come back on Wednesday and now it's $1.6M and I didn't touch anything! I'm never using that tool again, I can tell you that.
- Would you like to see the individual line items for the benchmarked estimates?
  - Not really… maybe in a tooltip? If I have a question about a number I'm honestly probably just going to navigate to the estimate in question.
- What could we build that would not just meet your expectations but delight you?
  - Better collaboration tools. As a Sr. Estimator I'd love to start giving more junior folks a chance to tackle these projects, but I need the ability to see what they're doing and why, to verify things aren't going haywire. Right now folks are just emailing me spreadsheets and its a nightmare to track. I especially need to understand anywhere they chose to override a number. That always needs to be justified.

### Alex, Estimator at Plymouth Company (ENR 72, mostly commercial office buildings)

- What's your flow when cost modeling?
  - I find a few similar projects and normalize them by Cost/GSF (we also adjust by inflation and account for regional variations). Sometimes there are particular scopes in this project that we just don't have a good comparison for, so I'll add those in manually. I scan for outliers indicating something funky about that particular scope for that particular benchmark, tweaking any I find. I like to be as transparent as possible with my team, so I make sure to highlight any cells that I change along with a comment explaining why I made the change. So much of this knowledge is trapped in Sr Estimator's heads.
- What's most important to you about this view?
  - Accuracy. If we give a number to an owner that turns out to be majorly off that is a huge reputational issue.
- How could you picture this project going wrong?
  - AI nonsense. We're professionals signing contracts. You can't just give me some magic number and ask me to trust it. If that number is off by an order of magnitude that can mean bankruptcy. Every number we give we have to be able to back up with evidence demonstrating how we got there.
- Would you like to see the individual line items for the benchmarked estimates?
  - Uh... I think so. It's always good to be able to connect the dots to underlying data.
- What could we build that would not just meet your expectations but delight you?
  - It would be amazing if we could somehow use the finished Cost Model as the basis for starting estimating from? Our current system is so fractured, we're constantly doing rework. Anything Ediphi can do to reduce that rework would be good.

### Gary, Estimator at HBA (ENR 110, specializes in large hotels)

- What's your flow when cost modeling?
  - We do mostly hotels, so the big things we care about are Cost / Key ("Key" here basically mean guest room) and Cost / Parking Spot. So we normalize projects against those metrics. We group our costs by Use Group then UF1. One thing to be aware of: we benchmark a _lot_ of estimates, to ensure we have good coverage of all the different unique traits different projects can have.
- What's most important to you about this view?
  - Density. Lots of tools treat me with kid gloves and it drives me nuts. Just give me all the information! I'm a skilled professional, don't try to do my job for me.
- How could you picture this project going wrong?
  - Long, hand-holdy UI workflows. This has to be fast to use or it isn't worth it.
- Would you like to see the individual line items for the benchmarked estimates?
  - If it doesn't crowd things, sure? The key thing is the value of the group, though.
- What could we build that would not just meet your expectations but delight you?
  - We need to make sure that we strictly limit who can mark an estimate as benchmarked. Or have a request/approval process. We currently just have a shared folder where people put stuff and it gets crowded with junk that random folks put in there.

### Terry, Jr. Estimator at Cornwall Construction (ENR 230, small footprint retail)

- What's your flow when cost modeling?
  - My boss keeps a DB of up-to-date cost estimates for each sort code, so I use a join table in Excel to merge those in to the scopes that I know the project will involve.
- What's most important to you about this view?
  - Clarity. I get overwhelmed by having too much on screen at once. Only show me what I need to see to solve the problem I'm tackling.
- How could you picture this project going wrong?
  - Over-complicating it?
- Would you like to see the individual line items for the benchmarked estimates?
  - Oh… yeah, I think so. It's always good to be able to connect the dots to underlying data.
- What could we build that would not just meet your expectations but delight you?
  - This feels like the type of project where AI could probably help? We have all this historical data… as long as I can define some basic information about the project (e.g. number of floors, sqft of use group per floor, city, etc) I'd think the system should be able to just tell me what the cost should be? That's basically what my boss is doing right now with the DB of costs, except we don't update it as often as we should.

### Sarah, Head of Preconstruction at Goldman Construction (ENR 170, specializes in office buildings)

- What's your flow when cost modeling?
  - My team pulls a few comparable projects, normalizes by Cost/GSF, and averages them, that's the baseline. But for a handful of categories where we've been burned before (curtain wall, sitework, MEP) I don't want the average, I want the highest benchmark. That $60/sqft project is the one telling you the truth about what can go wrong; averaging it away is how you eat a $2M miss. Any tool has to let me set that per category, not globally.
- What's most important to you about this view?
  - Defensibility. Every figure needs to trace back to which benchmark it came from and what rule produced it: average, max, override.
- How could you picture this project going wrong?
  - If it forces averages on everything. My estimators would just export to Excel to redo the risky categories by hand.
- Would you like to see the individual line items for the benchmarked estimates?
  - Not for me personally, I live at the summary level. If something looks off I'll ask the estimator who built it to walk me through it, that conversation is more valuable than me digging through line items anyway.
- What could we build that would not just meet your expectations but delight you?
  - Close the loop with actuals. We put all this care into the model, the job buys out, and nobody ever goes back to check how we did. If the tool showed me estimate vs. final cost on completed projects, I'd know which of our benchmarks to trust and my team would get better every cycle.

### Peter, Jr Estimator at West Coast GC (ENR 45, health centers)

- What's your flow when cost modeling?
  - Honestly I'm still learning the flow. My senior picks the benchmark projects and sets up all the project parameters, and I do the merging and cleanup.
- What's most important to you about this view?
  - Just show me the numbers I'm working on. A lot of tools throw all this project data at you: GSF, floor counts, use group breakdowns, site info, and I don't touch any of that. When it's all on screen I lose track of what I'm actually supposed to be doing. If I could collapse or hide all the building stats and just see sort codes and costs, that would be perfect for me.
- How could you picture this project going wrong?
  - If it assumes everyone using it knows everything? Like if I open it and it's a wall of metrics and abbreviations, I'm going to be scared of clicking the wrong thing.
- Would you like to see the individual line items for the benchmarked estimates?
  - Yeah, actually. That's kind of how I learn, going into old estimates and seeing how the Estimator priced things. If I could click into a benchmark and see how it was built, that would save me from asking so many questions.
- What could we build that would not just meet your expectations but delight you?
  - An undo button for everything, honestly. In Excel I once broke a formula and nobody caught it for a week. If I could see a history of what I changed and roll things back, I'd feel a lot safer working in the real model instead of a copy.
