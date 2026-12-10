/* The Builder Day FAQ, every question, in six groups. Drawn at /faq; the day pages' Questions link here. */
import { PRIZE_TABLE, type Group } from './blocks';

export const FAQ: Group[] = [
  {
    id: 'basics', title: 'The basics', items: [
      { q: 'What is Builder Day?', a: ['A 90-minute buildathon from Supabase, happening on the same day in 14 cities. You build a project with Supabase and the AI tool you prefer, put it online, and collect votes. The top 3 in your city pitch to the judges, and the judges pick the city winner. All three finalists move on to a global round.'] },
      { q: 'Which cities?', a: ['Austin, London, Manta, Mexico City, New York City, Nouakchott, Peshawar, Rosario, San Francisco, San Salvador, Santiago, Seoul, Singapore and Toronto.'] },
      { q: 'Is this a hackathon?', a: ['We call it a buildathon. Hackathons usually reward the most technically difficult project. Here your project also has to be easy to understand in a few seconds, because people vote on it.'] },
      { q: 'Do I need to be a developer?', a: ['No. People who have never written code have built and published a working project in this format. Bring a device you can build on, and the AI tool you like.'] },
      { q: 'What does it cost?', a: ['Nothing. Entry, food and drinks, and swag are free.'] },
      { q: 'What do I need to bring?', a: ['A device you can run your AI tool on, and an idea. Bring a charger too.'] },
      { q: 'Should I set anything up before I arrive?', a: ['Yes, and it saves you five important minutes. Create your Supabase, GitHub and deployment accounts (Vercel or similar) before you come.'] },
    ],
  },
  {
    id: 'building', title: 'Building', items: [
      { q: 'Is there a theme?', a: ['No. Build whatever you want, from a personal tool to a video game.'] },
      { q: 'What kind of project wins?', a: ['The ones people want to show to someone else. The most original, the most fun, the one nobody expected.', 'It still has to work, though. A great idea that does not run loses to a small one that does.'] },
      { q: 'Can I build in a team?', a: ['No. Everyone builds on their own, and one person submits one project.'] },
      { q: 'Which AI tool can I use?', a: ['Any tool you like. Most cities have a partner that gives you credits for one specific tool, and your host will tell you which one.'] },
      { q: 'Does my project have to use Supabase?', a: ['Yes. Your project has to use at least one of these Supabase features: Database, Auth, Storage, Edge Functions or Realtime. Projects that use none are disqualified.'] },
      { q: 'What counts as using Supabase?', a: ['Using one or more of those five features in your project. Adding the Supabase client to a file does not count. When you submit, the platform reads your code and shows which features you used.', 'Database is the most common, and the easiest to start with in 90 minutes.'] },
      { q: 'I do not know how to add a Supabase feature. Where do I start?', a: ['Use [supabase.com/library](https://supabase.com/library). It has ready-made blocks for sign-in, file upload, realtime chat, paginated lists and more, plus full starter apps. You add one to your project with a single command, so it is the fastest way to get a feature working inside 90 minutes.', 'It also has ready-made prompts. You copy one and give it to your AI agent, instead of explaining what you want from the start. You can look at all of this before the day.'] },
      { q: 'Can I plan my project before the day?', a: ['No. Come with an idea, not with a plan.', 'An idea is one sentence: an app that helps my team book meeting rooms. Bring that, and it will save you time.', 'A plan is everything after that. No tables, no screens, no diagrams, no list of features, no prompts written at home. Leave all of it for the 90 minutes. Everyone starts from the same place at minute 0, and that is what makes it fair.'] },
      { q: 'Can I use code I wrote before the event?', a: ['No. Not a repo, not a starter project, not a template you prepared, not a single file you wrote earlier. All the code is written during the 90 minutes.', 'You can of course start a new app the normal way, the same command everyone else uses, and you can use public libraries and the blocks in [supabase.com/library](https://supabase.com/library). What you cannot bring is your own earlier work.', 'If you bring work you did before today, you are disqualified. We check every submission, and your host makes the final decision.'] },
      { q: 'Can I keep working on it afterwards?', a: ['Yes.'] },
      { q: 'Who owns my project?', a: ['You do. The code and the idea are yours. You can keep working on it, publish it or sell it after the event. Supabase takes no part of it.', 'Your project is public during the event, because people have to see it to vote, and we may show it later when we talk about Builder Day, with your name on it.'] },
    ],
  },
  {
    id: 'submitting', title: 'Submitting', items: [
      { q: 'What do I submit?', a: ['A functional app, deployed. Two links: the public URL where your app runs (like my-app.vercel.app), and its public GitHub repo.', 'Not a video, slides or a design file. The platform records the video for you.'] },
      { q: 'Where do I submit?', a: ['On the Builder Day platform, at [supabase.com/builderday](/). You sign in with your Supabase account.'] },
      { q: 'Can I submit from my AI agent?', when: 'mcp', a: ['Yes. You can install the Builder Day MCP from the [Get ready](/#ready) section on the site, and then submit from Claude, Codex or whichever agent you use. It is optional, and you can set it up days before.'] },
      { q: 'Do I have to check in to take part?', a: ['To submit a project, yes. Checking in at the door is what allows you to submit. You can vote without checking in.'] },
      { q: 'What if my Supabase email is different from the one I registered with?', a: ['You connect them once. Your account page has a link for this: enter the email you used on Luma, we send you a six digit code, and you enter it. That email is then saved as your second email. You still sign in with Supabase every time, but now the platform knows who you are.', 'This only works with an email that is registered for one of the cities. If it is not, the page tells you right away instead of sending a code. Your host can also add you by hand on the day.'] },
      { q: 'Can I submit a localhost URL?', a: ['No, your project has to be online. If you have never done this, ask your AI tool to deploy it to Vercel or Netlify, and ask a co-host for help.'] },
      { q: 'Can my repo be private?', a: ['No, it has to be public. We cannot check a private repo, so we cannot accept one.'] },
      { q: 'Do I need a demo video or slides?', a: ['No. The platform records a video of your site automatically.'] },
      { q: 'Can I upload my own image instead?', a: ['No. Voters see what you actually built, so your home page matters.'] },
      { q: 'Where does my project’s title and description come from?', a: ['From your page. The platform reads the title, the description and the icon from the site you submit. You do not type them anywhere, so set them on your page before you submit.'] },
      { q: 'When should I submit?', a: ['When one thing works and your page explains what the project is for. Not before that, and not at the last minute.', 'The timing matters because your entry cannot be edited. At that moment the platform takes your preview: a video of your site, plus the title, the description and the icon from your page. None of it changes later. This is what every voter sees before they decide whether to open your project and vote. If you submit an empty page early, that empty page is your preview for the rest of the event.'] },
      { q: 'So what should I do?', a: ['Build one main feature until it works, and make your page say what the project is for. Submit then. Keep building for the rest of the 90 minutes.', 'You do not have to finish everything before you submit. You only have to reach the point where someone who has never seen your project understands it in a few seconds.'] },
      { q: 'Can I submit again later?', a: ['You have one entry, and it cannot be edited. Until minute 90 you can delete it and submit again, but the new entry starts from zero: every vote the old one had is gone. So pick the right moment.', 'You can keep building until minute 90, and anyone who opens your link sees the current version. Only the preview stays the same.'] },
    ],
  },
  {
    id: 'voting', title: 'Voting', items: [
      { q: 'Who can vote?', a: ['You, and everyone else in the room. A few of them are scouts, and their votes count for more.'] },
      { q: 'How does voting work?', a: ['You get up to 10 votes. You can give only one vote to each project, so you choose up to 10 different projects, and each of your votes is worth 1 point.', '10 is a maximum, not a task. Use as many as you want.'] },
      { q: 'Can I vote for my own project?', a: ['No. The platform does not let you.'] },
      { q: 'Can I ask people to vote for my project?', a: ['You can share your project as much as you want, but do not pressure people to vote. Asking for votes seat by seat, trading votes, or asking someone to show who they voted for is not allowed.', 'Hosts can remove projects that break this rule.'] },
      { q: 'Who are the scouts?', a: ['A small group of invited people in each city. They vote like everyone else: up to 10 votes, one per project. The only difference is that each of their votes is worth 5 points.', 'We do not say who they are, and your host will not tell you.'] },
      { q: 'Why are there scouts?', a: ['So that the best projects reach the top 3, whoever built them.', 'Scouts look at every project, not only the ones people are talking about. From minute 60, when the leaderboard is on the big screen, they go through the projects that are not in the top 10.', 'So if you are not in the top 10 at minute 60, you are not out. A few scout votes move a project a long way.'] },
      { q: 'Do the judges vote?', a: ['No. The judges do not vote on the leaderboard. They hear the top 3 pitch and pick the city winner.'] },
      { q: 'When can I see who is winning?', a: ['From minute 60. Votes are counted from the start, but the leaderboard is hidden until then. It is on the big screen for the last 30 minutes.'] },
      { q: 'What decides the top 3?', a: ['Points, not the number of votes. If two projects have the same number of points, the host decides.'] },
    ],
  },
  {
    id: 'pitches', title: 'Pitches and prizes', lede: 'Votes get you on stage. Your pitch gets you the city title. Points decide who pitches. The judges decide who wins.', items: [
      { q: 'What happens at minute 90?', a: ['Voting closes and the timer stops. The host shows the top 10, then shows the top 3 and calls them to the front.'] },
      { q: 'Does everyone present?', a: ['No. Only the top 3 present. Everyone else watches. You do not have to prepare a presentation.'] },
      { q: 'How long is the pitch?', a: ['Three minutes, plus two minutes of questions from the judges.'] },
      { q: 'Can I use slides?', a: ['You can, but you do not need them, and after 90 minutes of building you will probably not have time to make any.', 'The best pitch is to open your project on the big screen and use it in front of the room. Show what it does instead of describing it. Three minutes is short.'] },
      { q: 'How do the judges pick the winner?', a: ['Three questions, and all three count the same.', { list: ['Does it work? It is online and it does what the pitch says.', 'Would you show it to a friend? It is fun, clever or surprising, and people want to see it.', 'Is it clear? You understand it in a few seconds, and the pitch explains why it matters.'] }, 'Each judge writes down one project. The host counts the votes and announces the winner.'] },
      { q: 'What are the prizes?', a: ['Over $30K in prizes worldwide.', PRIZE_TABLE] },
      { q: 'What if I come second or third in my city?', a: ['You are still in the competition. All three finalists from every city go to the global round, which is 42 finalists in total, and the Supabase team picks first, second and third place globally.'] },
      { q: 'When are the global winners announced?', a: ['The next day, Friday December 11, at the end of Launch Week 16.'] },
      { q: 'When do I get my prize?', a: ['It depends on the prize.', { list: ['The Meta Quest 3 is handed to the city winner on stage, on the day.', 'Supabase credits arrive in your account the next day.', 'Swag is sent to you after the event, once we know your size and address.', 'The global prizes are sent out after the winners are announced on Friday.'] }] },
    ],
  },
  {
    id: 'fair-play', title: 'Fair play', items: [
      { q: 'How do you check projects were built on the day?', a: ['We check every project automatically when you submit it, and it takes a few seconds. The check looks at how you use Supabase, at your commits, and at whether the project existed before today.'] },
      { q: 'What happens if my project gets flagged?', a: ['It is hidden from the leaderboard until a host approves it, so it gets no votes while it waits, and you will see a message telling you to find a host. A flag does not mean you are disqualified, and the check is often wrong. Open your Supabase dashboard and show a host where your app reads and writes data, and they can put your project back. The host makes the final decision and can also remove a project.'] },
      { q: 'What if my project breaks the rules?', a: ['You are disqualified, and you cannot submit something else instead.'] },
      { q: 'What should I do so my work is easy to verify?', a: ['Ask your agent to commit every feature or change while you work. A repo with only two or three commits for 90 minutes of work looks strange.'] },
    ],
  },
];
