/* The Builder Day rules, in their sections. Drawn at /rules; the FAQ and the day pages link here. */
import { PRIZE_TABLE, type Section } from './blocks';

export const RULES_PAGE: Section[] = [
  {
    id: 'who', title: 'Who can take part', body: [
      { list: [
        'Anyone at a Builder Day event. You have to be registered on your city’s event page and checked in at the door.',
        'Only people who have checked in can submit a project. You can vote without checking in, but you cannot compete. If you are not on the list, talk to your host.',
        'Sign in with your Supabase account. If you registered on Luma with a different email, connect the two from your account page: enter that email and the code we send you. You only do this once. The email has to be one that is registered for one of the cities.',
        'You build on your own. There are no teams, and one person submits one project.',
      ] },
    ],
  },
  {
    id: 'minutes', title: 'The 90 minutes', body: [
      { table: { head: ['Time', 'What happens'], rows: [
        ['Minute 0 to 60', 'You build, submit and vote. Voting is open from minute 0, but nobody can see the ranking.'],
        ['Minute 60 to 90', 'The leaderboard appears on the big screen. You can still build, still submit and still vote.'],
        ['Minute 90', 'Voting closes. The top 3 are announced and they pitch on stage.'],
      ] } },
      'You build and vote for all 90 minutes. Submitting does not mean you have to stop.',
    ],
  },
  {
    id: 'build', title: 'What you build',
    lede: 'Three things help you do well: make something people want to show to a friend, make sure it actually works, and make it simple enough that someone understands it in a few seconds.',
    body: [
      { list: [
        'There is no theme. Build anything you want.',
        'Your project must use at least one of these Supabase features: Database, Auth, Storage, Edge Functions or Realtime. Projects that use none are disqualified. Adding the Supabase client to a file does not count.',
        'You have to build your project during the event. Come with an idea, not with a plan. No code, no screens, no tables, no diagrams, no prompts written before today.',
        'You can use any AI tool you like.',
        'If you do not know how to add a Supabase feature, use [supabase.com/library](https://supabase.com/library). It has ready-made blocks for sign-in, file upload, realtime chat and more, and you add one to your project with a single command. It also has ready-made prompts you can copy and give to your AI agent.',
        'Build one main feature first, and make it clear what your project is for. Then keep adding to it. Voters decide whether to open your project based on a short preview, so a project that explains itself does better than a bigger one that does not.',
      ] },
    ],
  },
  {
    id: 'submit', title: 'What you submit', body: [
      'Submit on the Builder Day platform. Sign in with your Supabase account.',
      { when: 'mcp', then: 'You can also submit directly from your AI agent. Install the Builder Day MCP from the [Get ready](/#ready) section at supabase.com/builderday. You can do this days before the event. It is optional, and the website works just as well.' },
      { list: [
        'Your live public URL. The project has to be online. Localhost links are not accepted.',
        'Your GitHub repo, and it has to be public. We cannot check a private repo, so we cannot accept one.',
        'Your Supabase account, connected, and the Supabase project you used.',
      ] },
      'Notes:',
      { list: [
        'You have one entry, and it cannot be edited. Until minute 90 you can delete it and submit again, but the new entry starts from zero votes, so pick the right moment.',
        'When you submit, the platform takes your preview: a video of your site, plus its title, description and icon. The preview never changes after that. It is what every voter sees before they decide whether to open your project and vote.',
        'The title, the description and the icon come from your page. You do not type them anywhere, so set them on your site before you submit.',
        'You cannot upload your own image. People see what you actually built. You do not need to prepare a demo video or slides.',
        'You can keep building until minute 90, and anyone who opens your link sees the current version. Only the preview stays the same.',
      ] },
      'When to submit: when one main feature works and your page explains what the project is for. Do not submit an empty page early, and do not wait until minute 89. Submit at that point, then keep building for the rest of the 90 minutes.',
    ],
  },
  {
    id: 'voting', title: 'Voting', body: [
      { list: [
        'You get up to 10 votes. You can give only one vote to each project. 10 is a maximum, and you do not have to use them all.',
        'You cannot vote for your own project. The platform does not let you.',
        'Each of your votes is worth 1 point.',
        'Scouts vote like everyone else, but each of their votes is worth 5 points. Scouts are a small group of invited people in each city, and we do not say who they are. Their job is to look at every project, including the ones nobody is talking about. Being outside the top 10 at minute 60 does not mean you are out.',
        'The judges do not vote. They pick the city winner after the pitches.',
        'Nobody sees the ranking until minute 60. Votes are counted from the start, but the leaderboard stays hidden until then.',
        'The leaderboard is ranked by points, not by the number of votes.',
        'The 3 projects with the most points go to the pitch round. If two projects have the same number of points, the host decides.',
        'Fair voting. Share your project as much as you want, but don\'t pressure people to vote. Asking for votes seat by seat, trading votes, or asking someone to show who they voted for is not allowed. Hosts can remove projects that break this rule.',
      ] },
    ],
  },
  {
    id: 'pitch', title: 'The pitch round',
    lede: 'Votes get you on stage. Your pitch gets you the city title. Points decide who pitches. The judges decide who wins.',
    body: [
      { list: [
        'The top 3 appear on screen and are called to the front.',
        'Each finalist has 3 minutes to pitch, plus 2 minutes of questions from the judges.',
        'Open your project on the big screen and use it. Show what it does. Three minutes is short, and people believe what they see working.',
        'Slides are allowed, but you do not need them and you will probably not have time to make them.',
        'The judges pick the city winner.',
        'All 3 finalists move on to the global round.',
      ] },
    ],
  },
  {
    id: 'prizes', title: 'Prizes', body: [
      'Over $30K in prizes worldwide.',
      PRIZE_TABLE,
      'Every city sends its 3 finalists to the global round, so there are 42 finalists in total. The Supabase team picks first, second and third place globally. We announce them the next day, at the end of Launch Week 16.',
    ],
  },
  {
    id: 'fair-play', title: 'Fair play', body: [
      { list: [
        'We check every project automatically when you submit it. It takes a few seconds. The check looks at whether you really use Supabase, whether your commits are from today, and whether the project existed before today.',
        'If your project is flagged, it is hidden from the leaderboard until a host approves it, so it gets no votes while it waits. You will see a message on your project telling you to find a host.',
        'A flag does not mean you are disqualified. The check is often wrong. Go and talk to a host: open your Supabase dashboard and show them where your app reads and writes data. They can approve it and put your project back.',
        'The host makes the final decision, and can remove a project.',
        'If what you submit breaks the rules, you are disqualified. You cannot submit something else instead.',
        'Ask your agent to commit every feature or change while you work. If your repo has only two or three commits for 90 minutes of work, it is hard for us to check, and that is the most common reason a project gets flagged.',
      ] },
    ],
  },
  {
    id: 'yours', title: 'Your project', body: [
      'You own your project. The code and the idea are yours. You can keep working on it, publish it or sell it after the event. Supabase takes no part of it.',
      'Your project is public during the event, because people have to see it to vote. We may also show it later when we talk about Builder Day, with your name on it.',
    ],
  },
  {
    id: 'links', title: 'Useful links', body: [
      { list: [
        '[supabase.com/library](https://supabase.com/library) — ready-made blocks, starter apps and prompts for your agent',
        '[supabase.com/docs](https://supabase.com/docs) — documentation',
        '[supabase.com/builderday](/) — the platform, and the Get ready section',
      ] },
      'Questions: see the [Supabase Builder Day FAQ](/faq), or ask your host on the day.',
    ],
  },
];
