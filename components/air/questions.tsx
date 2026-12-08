'use client';
import { useMemo } from 'react';
import { FoldQuestions, QuestionsMore } from '@/components/preview/fold/questions';
import { MCP_ON, RULES, SERVER } from '@/lib/hackday-server';
import { EVENT, SCHED } from '@/lib/day-data';
import { PRIZE_SHEET, credits, prizeLine } from '@/lib/prizes';

/* Questions on the day pages, in the preview's open table. The day's own set: the preview asks how to take part before
   the day; on the day people ask why the counts are hidden, how voting works and when the winners are known. The
   numbers come from the event's record, so they match How it works. finalists: the page's own count. */

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function dayQuestions(finalists: number): [string, string][] {
  const end = SCHED.buildMin, show = EVENT.showAt ?? 0, top = EVENT.finalists;
  const place = ['1st', '2nd', '3rd'];
  return [
    ['Why can’t I see the vote counts?', `Each city keeps its counts hidden for the first ${show} minutes, so an entry doesn’t lead just because it came in early. Until then the list is in the order entries arrived. At minute ${show} the counts appear and stay live until everything closes at minute ${end}.`],
    ['How do I vote?', `Sign in with your Supabase account and press Vote on an entry. You have ${EVENT.voteBudget ?? 'unlimited'} votes in your city, one per entry. Press again to take a vote back, and the vote is yours to give again. Voting runs from the start to minute ${end}.`],
    ['How do the scouts vote?', `Like everyone: with the same Vote key, from the start, ${EVENT.voteBudget ?? 'unlimited'} votes and one per entry. Each of their votes counts ${EVENT.scoutWeight}, in the same count as everyone else’s. We don’t say who they are.`],
    ['How do I submit?', `${MCP_ON ? 'On your city’s page, or from your agent with the Builder Day server.' + (SERVER.live ? '' : ' The Builder Day server opens soon.') : 'On your city’s page, with your GitHub repo and the link to your app.'} Your host checks you in at the door first. Only checked-in people on the list can submit, until minute ${end}.`],
    ['What is checked?', RULES.join(' ')],
    ['Who goes to the final?', `The top ${top} by votes in each city when it closes, ${finalists} in all. Votes pick the ${top}. They demo on stage, and the judges pick the city winner. The winner gets ${prizeLine(PRIZE_SHEET.city.winner)}. The other two get ${prizeLine(PRIZE_SHEET.city.finalist)} each.`],
    ['When are the global winners known?', `${cap(PRIZE_SHEET.picker)} picks 1st, 2nd and 3rd from the ${finalists} finalists and announces them ${PRIZE_SHEET.announce}. ${PRIZE_SHEET.global.map((g) => place[g.place - 1] + ' wins a ' + g.thing + ' and ' + credits(g)).join('. ')}.`],
  ];
}

export function DayQuestions({ finalists }: { finalists: number }) {
  const how = useMemo(() => dayQuestions(finalists), [finalists]);
  return (
    <section id="questions" className="pf-part pf-q oa-part" data-part="questions" aria-labelledby="questions-h">
      <h2 id="questions-h" className="pf-h">Questions</h2>
      <FoldQuestions how={how} mode="open" />
      <QuestionsMore />
    </section>
  );
}
