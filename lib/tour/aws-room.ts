/**
 * The AWS room (re:Invent). Unlike the Vercel room it keeps every product
 * chapter: the visitor's app, sign-in, and models stay on AWS, and Supabase works
 * alongside them. Two pairings carry that: Amazon Cognito signs users in and
 * Postgres reads its tokens; AWS Lambda runs their services and reaches the
 * same Postgres as Edge Functions.
 *
 * The live chapters name no AWS service on screen, because none of them calls
 * one; the one exception is Amazon Cognito in the Auth chapter's provider
 * list, a documented capability rather than a call. The AWS lines the
 * presenter says live in talk_tracks; the finale diagram is an architecture,
 * so it draws both pairings. The Studio chapter is left out: booth visitors
 * never sign in to the dashboard.
 */
import type {
  DemoManifestEntry,
  Diagram,
  DiagramEdge,
  RunOfShowBeat,
} from "@/lib/tour/demo-types";

/** Chapter slugs (and run-of-show keys) the AWS room leaves out. */
export const AWS_SKIPPED_CHAPTERS = ["platform"];

export const AWS_OPENER_BEAT: RunOfShowBeat = {
  key: "whats-supabase",
  title: "Out of the box — seven services, or one project",
  minutes: 2,
  show: [
    "Press → once per service. Name each need as its row lands.",
    "Last press: the seven become one Supabase project. Read the three AWS names down the column: Lambda, Cognito, Bedrock.",
    "Point at Compute and say it is in private alpha.",
    "Point at Your agents under Your team. It is the same project, open to the tools people already use.",
  ],
  close: {
    engineer:
      "Supabase accepts Cognito tokens as a third-party provider, and Lambda reaches Postgres through the pooler. Nothing on the AWS side gets rewritten.",
    architect:
      "Your AWS services stay where they are. One Supabase project holds the data, the files, the vectors, and the events under one security model.",
    exec: "Bought on AWS Marketplace, so it draws down the commit you already have instead of adding a vendor to contract.",
  },
};

export const AWS_COMPOSITION_BEAT: RunOfShowBeat = {
  key: "composition",
  title: "Composition — your app on AWS, one database behind it",
  minutes: 3,
  show: [
    "Open the composition diagram and arrow through the steps.",
    "On the Cognito and Lambda steps, name the pair: the AWS service keeps its job, Supabase adds the data layer.",
    "Hold on the final frame and deliver the closing line.",
  ],
  close: {
    engineer:
      "One token from Cognito, one policy in Postgres, whether the request comes from the browser, an Edge Function, or Lambda.",
    architect:
      "Postgres is the center of gravity beside your AWS services: every Supabase product composes through it, under one security model.",
    exec: "Your AWS investment stays in place. The integration work behind the app shipped with the platform.",
  },
};

const FINAL_TITLE = "Your app on AWS, one database behind it";

export function awsDiagram(diagram: Diagram): Diagram {
  const nodes = [
    ...diagram.nodes.map((n) =>
      n.id === "client" ? { ...n, label: "Your app on AWS" } : n
    ),
    { id: "cognito", label: "Amazon Cognito", sublabel: "your user pool", x: 20, y: 120, w: 200 },
    { id: "lambda", label: "AWS Lambda", sublabel: "your services", x: 975, y: 120, w: 195 },
  ];
  const edges: DiagramEdge[] = [
    ...diagram.edges,
    { id: "cognitojwt", from: "cognito", to: "postgres", label: "read by RLS", fromSide: "right", toSide: "left" },
    { id: "pooler", from: "lambda", to: "postgres", label: "via pooler", fromSide: "left", toSide: "right" },
  ];

  const steps = diagram.steps.flatMap((s, i) => {
    if (i === diagram.steps.length - 1) {
      return [
        {
          ...s,
          title: FINAL_TITLE,
          narration:
            "This is the whole tour on one screen. Your app, Cognito, and Lambda stay on AWS. Behind them, Postgres is the center of gravity, and every Supabase product composes through it.",
          activeNodes: [...s.activeNodes, "cognito", "lambda"],
          activeEdges: [...s.activeEdges, "cognitojwt", "pooler"],
        },
      ];
    }
    if (s.title === "Identity is a row away") {
      return [
        s,
        {
          title: "Cognito signs in, Postgres decides",
          narration:
            "Amazon Cognito signs users in. Supabase accepts its tokens as a third-party provider, so the same row-level policies decide what each Cognito user can see.",
          activeNodes: ["cognito", "postgres"],
          activeEdges: ["cognitojwt"],
        },
      ];
    }
    if (s.title === "Compute beside the data") {
      return [
        s,
        {
          title: "Lambda and Edge Functions, one database",
          narration:
            "AWS Lambda runs your services and AWS event handlers, and reaches the same Postgres through the pooler. Edge Functions run next to the data. Both see the same rows.",
          activeNodes: ["lambda", "edgefn", "postgres"],
          activeEdges: ["pooler", "samedb"],
        },
      ];
    }
    return [s];
  });

  return { ...diagram, nodes, edges, steps };
}

/** Supabase Compute, after Vector. Private alpha, so nothing runs live. */
export const AWS_COMPUTE_BEAT: RunOfShowBeat = {
  key: "compute",
  title: "Compute — agent sandboxes and always-on services",
  minutes: 1,
  show: [
    "Point at the private alpha tag first, and say this is the one chapter that doesn't run live.",
    "Read the two cards, then the deploy command.",
  ],
  close: {
    engineer: "Services run Node, Deno, or any Dockerfile. You deploy them with supabase compute deploy, and they run next to the database.",
    architect: "Code your agents write runs in a short-lived sandbox built for untrusted code, in the same region and network as your Postgres.",
    exec: "Agent sandboxes and backends run on one platform, with no extra vendor to contract.",
  },
};

/** Multigres, after Compute. Private alpha, so the failover is scripted, not live. */
export const AWS_MULTIGRES_BEAT: RunOfShowBeat = {
  key: "multigres",
  title: "Multigres — high availability, in private alpha",
  minutes: 2,
  show: [
    "Press → to take zone a down. Let the disconnect icon land before you speak.",
    "Press → again for the promotion: zone b becomes the primary.",
    "Point at the status line under the diagram.",
  ],
  close: {
    engineer: "Your app keeps one standard Postgres connection string, pooling is built in, and you don't change any app code.",
    architect: "Each project runs three Postgres nodes across availability zones, and a replica is promoted automatically when the primary fails.",
    exec: "The database stays up through a zone outage. It's in private alpha, and paid-plan organizations can request access.",
  },
};

/**
 * The tour manifest as the AWS room sees it. The Platform beat drops out
 * (AWS_SKIPPED_CHAPTERS), Compute and Multigres join after Vector, and
 * newIndex re-points the vision beats.
 */
export function awsManifest(demo: DemoManifestEntry): DemoManifestEntry {
  // visionBeats index into runOfShow, so map each old index to its new one.
  const runOfShow: RunOfShowBeat[] = [];
  const newIndex: (number | undefined)[] = [];
  for (const b of demo.runOfShow) {
    if (b.key && AWS_SKIPPED_CHAPTERS.includes(b.key)) {
      newIndex.push(undefined);
      continue;
    }
    newIndex.push(runOfShow.length);
    if (b.title.startsWith("Out of the box")) runOfShow.push(AWS_OPENER_BEAT);
    else if (b.title.startsWith("Composition")) runOfShow.push(AWS_COMPOSITION_BEAT);
    else if (b.title.startsWith("Vector")) runOfShow.push(b, AWS_COMPUTE_BEAT, AWS_MULTIGRES_BEAT);
    else runOfShow.push(b);
  }
  const visionBeats = demo.visionBeats
    .map((i) => newIndex[i])
    .filter((i): i is number => i !== undefined);
  return {
    ...demo,
    runOfShow,
    visionBeats,
    explainTour: demo.explainTour.filter((id) => id !== "tour-studio"),
    diagram: awsDiagram(demo.diagram),
  };
}
