import type { Habit, Task } from "./snapshots/1.0.0/Planning";
import type { JournalEntry } from "./snapshots/1.0.0/Journal";
import type { TaskHistoryEvent } from "./snapshots/1.0.0/Atlas";

const dailyPlans = [
  ["Outline the history essay", "Sketch the home screen"],
  ["Find two sources for the essay", "Pack football boots"],
  ["Finish the first draft", "Fix the mobile menu"],
  ["Review geometry exercises", "Return the library books"],
  ["Proofread the history essay", "Test the new navigation"],
  ["Submit the history essay", "Record a short app demo"],
  ["Organize class notes", "Plan next week’s training"],
  ["Choose a science project", "Design the project icon"],
  ["Write the experiment plan", "Review French vocabulary"],
  ["Collect the first measurements", "Edit training clips"],
  ["Graph the experiment results", "Prepare the study playlist"],
  ["Write up the results", "Check the dark theme"],
  ["Submit the science report", "Clean the desk"],
  ["Back up project files", "Plan the next sprint"],
  ["Draft the English presentation", "Book a study room"],
  ["Make presentation slides", "Replace the worn boot laces"],
  ["Rehearse with the group", "Check the timer layout"],
  ["Present the group project", "Revise quadratic equations"],
  ["Finish the algebra worksheet", "Review the match footage"],
  ["Edit the highlight reel", "Sort photos from the game"],
  ["Check next week’s deadlines", "Plan a practice session"],
  ["Choose a topic for geography", "Draw the dashboard layout"],
  ["Find a map for the slides", "Test the phone layout"],
  ["Add labels to the map", "Send the mockup to the team"],
  ["Write the geography summary", "Review physics notes"],
  ["Turn in the geography project", "Pick clips for the demo"],
  ["Review the physics problem set", "Cut the demo to 30 seconds"],
  ["Organize physics notes", "Finish the last three problems", "Export the demo video"],
  ["Hand in the problem set", "Show the demo to the coding club"],
  ["Prepare for the French quiz", "Plan Saturday’s football drills"],
];

const reflections: [number, string, JournalEntry["mood"], JournalEntry["energy"], number][] = [
  [22, "Finished the essay before training. Reading the last paragraph aloud helped catch two awkward sentences.", "Good", "Good", 4],
  [18, "The first measurements were all over the place. I’ll repeat them with the same setup tomorrow.", "Okay", "Average", 3],
  [15, "The report is in. The chart made the results much easier to explain.", "Great", "High", 5],
  [11, "We ran a minute over in rehearsal. Cutting the second example should fix it.", "Okay", "Average", 3],
  [7, "Spent the morning on the highlight reel. The last pass before the goal is my favorite clip.", "Great", "High", 5],
  [4, "The map was hard to read on a phone. Bigger labels made a huge difference.", "Good", "Good", 4],
  [2, "The geography project is done. I saved the best three clips for the demo.", "Good", "Average", 4],
  [1, "The shorter edit works better. I still need to check the audio before exporting.", "Good", "Good", 4],
  [0, "Sorted the physics notes by topic. I’ll do the last three problems before opening the video editor.", "Good", "Good", 4],
];

export function sampleMonth(now: Date) {
  const date = (offset: number, hour = 12) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour);
  const key = (offset: number) => {
    const d = date(offset);
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
  };
  const stamp = (offset: number, hour: number) =>
    new Date(Math.min(now.getTime(), date(offset,hour).getTime())).toISOString();
  const counts = [2,1,2,0,2,2,1, 1,2,2,1,2,2,0, 2,2,1,2,1,2,2, 1,2,1,2,2,2,1];
  const tasks: Task[] = [];
  const history: TaskHistoryEvent[] = [];
  dailyPlans.forEach((plan,index) => {
    const offset = index - 27;
    plan.forEach((text, order) => {
      const id = tasks.length+1;
      const completed = order < (counts[index] ?? 0);
      tasks.push({id, text, date:key(offset), order, completed});
      const record = (type: "created" | "completed", hour: number) => {
        history.push({id:"sample-"+id+"-"+type, taskId:id, taskText:text, taskDate:key(offset),
          type, timestamp:stamp(Math.min(offset,0),hour)});
      };
      record("created", 7);
      if (completed) record("completed", 10+order*5);
    });
  });
  history.sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
  const habits: Habit[] = [
    ["Read 15 pages", "1110111011111011011110111111"],
    ["Practice football", "1100101011010010110101100110"],
    ["Work on a coding project", "1010110110100011101111011011"],
    ["Review flashcards", "11100111101110"],
  ].map(([name, pattern],order)=>({
    id:101+order, name, order, createdAt:key(1-pattern.length),
    completedDates:Array.from(pattern).flatMap((bit,i)=>bit==="1"?[key(i+1-pattern.length)]:[]),
  }));
  const journal:JournalEntry[] = reflections.map(([ago,text,mood,energy,rating])=>({
    date:key(-ago), text, mood, energy, rating, updatedAt:stamp(-ago,20),
  }));
  return {tasks, habits, journal, "task-history":history};
}

// V1 may already have written four empty arrays on an earlier visit.
// Once seeded, deleting the examples must not make them reappear.
export function seedEmptyV1(scope:string) {
  const prefix = "atlas-v1:"+scope+":";
  const marker = prefix+"samples";
  if (localStorage.getItem(marker)) return;
  const samples = sampleMonth(new Date());
  for (const name of Object.keys(samples)) {
    const saved = JSON.parse(localStorage.getItem(prefix+name) ?? "[]");
    if (!Array.isArray(saved) || saved.length) {
      localStorage.setItem(marker,"existing");
      return;
    }
  }
  for (const [name, data] of Object.entries(samples)) {
    localStorage.setItem(prefix+name,JSON.stringify(data));
  }
  localStorage.setItem(marker,"added");
}
