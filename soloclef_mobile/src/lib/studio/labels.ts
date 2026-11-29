// What the Studio says, in the website's words (the website's messages/
// en.json, "notebooks", "report_view", "explain", "quiz", "mind_map",
// "publicSharing"): the kinds, their options, the fields, the phases and
// statuses, the report templates. tests/web/studio-labels.test.ts holds every
// string here to the web's file, so the phone never says something the
// website doesn't. English only: the app has no message catalogue for the
// other five languages (docs/coverage.md, "Language": Partial).
import type { KnownPhase, StudioKind } from "./catalog";

export type KindWords = {
  label: string;
  tooltip: string;
  dialog_title: string;
  description: string;
  focus_label: string;
  focus_placeholder: string;
  ideas_label: string;
};

export const KINDS: Record<StudioKind, KindWords> = {
  audio: {
    label: "Audio overview",
    tooltip: "Generate a podcast-style conversation about your sources.",
    dialog_title: "Customize audio overview",
    description: "Two hosts (or one, for a brief) talk through your sources.",
    focus_label: "What should the AI hosts focus on?",
    focus_placeholder: "e.g. Focus on the methods and what they mean for practice",
    ideas_label: "Ideas for the hosts",
  },
  video: {
    label: "Video overview",
    tooltip: "Generate an explainer video, presented to you by AI.",
    dialog_title: "Customize video overview",
    description: "A narrated, animated video built from your sources.",
    focus_label: "What should the video focus on?",
    focus_placeholder: "e.g. Explain the key finding to a new colleague",
    ideas_label: "Ideas for the narrator",
  },
  report: {
    label: "Reports",
    tooltip: "Create a structured report or an interactive overview.",
    dialog_title: "Create report",
    description: "A written report from your sources, as a document or an interactive page.",
    focus_label: "Anything to emphasize?",
    focus_placeholder: "e.g. Keep it to two pages and highlight open questions",
    ideas_label: "Angles",
  },
  slides: {
    label: "Slide deck",
    tooltip: "Create an editable PowerPoint deck from your sources.",
    dialog_title: "Customize slide deck",
    description: "An editable .pptx deck built from your sources.",
    focus_label: "What should the deck cover?",
    focus_placeholder: "e.g. A 10-minute teaching session for residents",
    ideas_label: "Angles",
  },
  mindmap: {
    label: "Mind map",
    tooltip: "Map the main ideas in your sources and how they connect.",
    dialog_title: "Customize mind map",
    description: "A hierarchical map of the ideas in your sources.",
    focus_label: "What should the map center on?",
    focus_placeholder: "e.g. Center it on diagnosis and management",
    ideas_label: "Map outlines",
  },
  flashcards: {
    label: "Flashcards",
    tooltip: "Create flashcards for active recall.",
    dialog_title: "Customize flashcards",
    description: "A study deck with questions on one side and answers on the other.",
    focus_label: "What should the cards test?",
    focus_placeholder: "e.g. Definitions and cut-off values",
    ideas_label: "What to test",
  },
  quiz: {
    label: "Quiz",
    tooltip: "Create a scored multiple-choice quiz.",
    dialog_title: "Customize quiz",
    description: "Single-answer questions with scoring.",
    focus_label: "What should the quiz cover?",
    focus_placeholder: "e.g. Clinical reasoning rather than recall",
    ideas_label: "What to test",
  },
  data_table: {
    label: "Data table",
    tooltip: "Extract the key facts and figures into a spreadsheet.",
    dialog_title: "Create data table",
    description: "An Excel workbook of the structured facts in your sources.",
    focus_label: "What should the table capture?",
    focus_placeholder: "e.g. One row per study with sample size and main outcome",
    ideas_label: "Table designs",
  },
  infographic: {
    label: "Infographic",
    // A poster drawn by the server's code from the material, not a picture painted by a model.
    tooltip: "Turn the key facts into one poster.",
    dialog_title: "Create infographic",
    description: "A single poster that presents the key facts and figures at a glance.",
    focus_label: "Describe the infographic you want to create",
    focus_placeholder: "e.g. Lead with the 3 key numbers and chart the trend",
    ideas_label: "Key messages",
  },
};

export const KIND_LABELS: Record<string, string> = Object.fromEntries(Object.entries(KINDS).map(([kind, words]) => [kind, words.label]));

export const FIELDS: Record<string, string> = {
  format: "Format",
  length: "Length",
  detail: "Level of detail",
  count: "Number",
  difficulty: "Difficulty",
  file_type: "File type",
  language: "Language",
  template: "Template",
  style: "Visual style",
  visual_style: "Choose visual style",
  orientation: "Orientation",
};

type OptionWords = { label: string; description?: string };

/** options[kind][field][value]. */
export const OPTIONS: Record<StudioKind, Record<string, Record<string, OptionWords>>> = {
  audio: {
    format: {
      deep_dive: { label: "Deep dive", description: "A lively conversation between two hosts, unpacking and connecting topics in your sources." },
      brief: { label: "Brief", description: "A bite-sized overview to help you grasp the core ideas quickly." },
      critique: { label: "Critique", description: "An expert review of your sources, with constructive feedback." },
      debate: { label: "Debate", description: "A thoughtful debate between two hosts, illuminating different perspectives." },
    },
    length: { short: { label: "Short" }, default: { label: "Default" }, long: { label: "Long" } },
  },
  video: {
    format: {
      explainer: { label: "Explainer", description: "A structured, comprehensive overview that connects the dots." },
      short: { label: "Short", description: "A bite-sized video that lands the core idea quickly." },
    },
    visual_style: {
      auto: { label: "Auto-select", description: "The video's author picks a look that suits the material." },
      custom: { label: "Custom", description: "Describe the look you want in a few words." },
      classic: { label: "Classic", description: "Clean editorial slides: off-white, navy text, one blue accent." },
      whiteboard: { label: "Whiteboard", description: "Black ink on white, outlined cards, one red and one blue accent." },
      playful: { label: "Playful", description: "Pastel colours, rounded shapes and friendly icons." },
      dark: { label: "Dark", description: "Deep navy backgrounds with light text and a soft blue accent." },
      minimal: { label: "Minimal", description: "Lots of white space, very large type, few words per scene." },
    },
  },
  report: {
    format: {
      document: { label: "Document", description: "A structured, text-only document." },
      interactive: { label: "Interactive", description: "An interactive page with sections you can explore." },
    },
    file_type: { pdf: { label: "PDF" }, docx: { label: "Word" } },
  },
  slides: {
    format: {
      detailed: { label: "Detailed deck", description: "A comprehensive deck with full text, made to be read on its own." },
      presenter: { label: "Presenter slides", description: "Clean visual slides with talking points in the speaker notes." },
    },
    length: { short: { label: "Short" }, default: { label: "Default" }, long: { label: "Long" } },
  },
  mindmap: { detail: { overview: { label: "Overview" }, standard: { label: "Standard" }, detailed: { label: "Detailed" } } },
  flashcards: {
    count: { fewer: { label: "Fewer" }, standard: { label: "Standard" }, more: { label: "More" } },
    difficulty: { easy: { label: "Easy" }, medium: { label: "Medium" }, hard: { label: "Hard" } },
  },
  quiz: {
    count: { fewer: { label: "Fewer" }, standard: { label: "Standard" }, more: { label: "More" } },
    difficulty: { easy: { label: "Easy" }, medium: { label: "Medium" }, hard: { label: "Hard" } },
  },
  data_table: {},
  infographic: {
    style: {
      // Each says what the poster renderer draws (soloclef_studio/posterrender/styles.go), in a few words.
      auto: { label: "Auto-select", description: "Picks the style that suits the material." },
      "sketch-note": { label: "Sketch note", description: "Marker outlines on white, one blue accent." },
      editorial: { label: "Editorial", description: "Serif headline on warm paper, ruled columns." },
      instructional: { label: "Instructional", description: "Numbered steps with an amber accent." },
      "bento-grid": { label: "Bento grid", description: "Teal tiles of different sizes, big numbers in tiles of their own." },
      scientific: { label: "Scientific", description: "Panels lettered A, B, C, blue on white." },
      professional: { label: "Professional", description: "Slate and white, with a band of key numbers." },
    },
    orientation: { landscape: { label: "Landscape" }, portrait: { label: "Portrait" }, square: { label: "Square" } },
    detail: { concise: { label: "Concise" }, standard: { label: "Standard" }, detailed: { label: "Detailed" } },
  },
};

export function optionLabel(kind: StudioKind, field: string, value: string): string {
  return OPTIONS[kind]?.[field]?.[value]?.label ?? value;
}

export const PHASE_LABELS: Record<KnownPhase, string> = {
  preparing: "Preparing sources",
  drafting: "Drafting",
  authoring: "Writing the script",
  narrating: "Recording narration",
  reviewing: "Reviewing",
  repairing: "Fixing issues",
  rendering: "Rendering",
  verifying: "Checking the result",
  saving: "Saving",
  waiting_for_sandbox: "Waiting for a sandbox",
  awaiting_brief: "Waiting for your approval in the chat",
};

export const STATUS_LABELS: Record<string, string> = { queued: "Queued", running: "Generating", ready: "Ready", failed: "Failed", cancelled: "Cancelled" };

/** The seeded report templates' names and descriptions; the account's own edit shows as written. */
export const TEMPLATES: Record<string, { title: string; description: string }> = {
  learning_overview: { title: "Learning overview", description: "Summarizes key concepts to help you learn the material." },
  briefing_doc: { title: "Briefing doc", description: "Overview of your sources featuring key insights and quotes." },
  study_guide: { title: "Study guide", description: "Short-answer quiz, essay questions and a glossary of key terms." },
  blog_post: { title: "Blog post", description: "An engaging article that makes your sources easy to read." },
};

export const WORDS = {
  default_suffix: "(Default)",
  default_is: (value: string) => `Default: ${value}`,
  language_default: "Default",
  generate_now: "Generate now",
  generation_started: "Generating — it will appear in Studio.",
  generate_failed: "Couldn't start the generation.",
  choose_sources: "Choose at least one source.",
  more_ideas: "More ideas",
  more_ideas_failed: "Couldn't get new ideas. The current ones are still here.",
  custom_topic: "Custom topic",
  custom_topic_description: "Write your own focus below.",
  focus_example: (example: string) => `e.g. ${example}`,
  custom_style_label: "Describe your style",
  custom_style_placeholder: "e.g. Retro 80s neon on a dark grid, bold magenta headings",
  template_saved: "Template saved.",
  template_save_failed: "Couldn't save the template.",
  template_save_default: "Save as default",
  template_prompt: "Template instructions",
  edit_template: (title: string) => `Edit ${title}`,
  source_count: (count: number) => (count === 0 ? "No sources" : count === 1 ? "1 source" : `${count} sources`),
  // The model that made an output, on its page and in its menu, as the web's row menu says it (back 2026-10-11, the owner's call).
  made_with: (model: string) => `Made with ${model}`,
  made_with_fallback: (model: string) => `Made with ${model} (fallback)`,
  try_again: "Try again",
  rename: "Rename",
  delete: "Delete",
  delete_output_confirm: (title: string) => `Delete “${title}”? This also deletes the generated file.`,
  studio_empty_title: "Studio output will be saved here.",
  studio_empty: "After adding sources, tap to add an audio overview, a mind map, and more.",
  phase_progress: (phase: string, progress: number) => `${phase} · ${progress}%`,
  status_progress: (progress: number) => `Generating ${progress}%`,
  play: "Play",
  open: "Open",
  more_actions: "More actions",
  select_all: "Select all sources",
  confirm: "Confirm",
  sources: "Sources",
  needs_sources_title: "This notebook has no sources yet",
  needs_sources_body: (output: string) => `${output} is made from your notebook's sources, and this notebook has none yet. Add some, or find them on the web, then come back to create it.`,
  needs_sources_add_hint: "Files, websites or documents you already have",
  needs_sources_research_hint: "Search Exa, Tavily, PubMed and more",
  add_sources: "Add sources",
  research_the_web: "Research the web",
  notify_ready_title: "Your Studio output is ready",
  notify_failed_title: "A Studio output couldn't be created",
  // The output view (notebooks.output_view).
  view_prompt: (count: number) => `View prompt and ${count === 1 ? "1 source" : `${count} sources`}`,
  prompt_title: "Prompt",
  no_prompt: "Made without a custom focus.",
  sources_title: "Sources",
  no_sources: "The sources it used are no longer in this notebook.",
  loading_sources: "Loading sources…",
  back: "Back to Studio",
  loading: "Loading…",
  open_failed: "Couldn't open this output.",
  // The report view (report_view).
  contents: "Contents",
  toggle_contents: "Show or hide contents",
  recommended: "Recommended",
  add: "Add",
  add_label: (kind: string, title: string) => `Add ${kind}: ${title}`,
  dismiss: (title: string) => `Dismiss suggestion: ${title}`,
  try_again_label: (title: string) => `Try again: ${title}`,
  generating: (kind: string) => `Generating ${kind}…`,
  failed: (kind: string) => `Couldn't generate this ${kind}`,
  start_failed: "Couldn't start it. Try again in a moment.",
  embed_failed: "Couldn't load this output. Open it from the Studio list.",
  report_open_failed: "Couldn't open this report.",
  loading_report: "Loading report…",
  // Explain.
  explain: "Explain",
  explain_flashcard_label: "Explain this card in the chat",
  explain_quiz_label: "Explain this question in the chat",
  explain_selection_label: "Explain the selected text in the chat",
  // Public sharing (publicSharing).
  share_output: "Share publicly",
  share_title_output: "Share this output publicly",
  share_description: (title: string) => `Create a read-only link to “${title}”.`,
  share_warning_title: "Anyone with the link can view this.",
  share_warning_body: "The link shows a copy as it is now, without sign-in.",
  share_expiry_label: "Link expires",
  share_expiry: { "7": "After 7 days", "30": "After 30 days", never: "Never" } as Record<string, string>,
  share_snapshot_note: "Later changes are not included. You can revoke the link at any time.",
  share_create: "Create link",
  share_cancel: "Cancel",
  share_done: "Done",
  share_copy: "Copy",
  share_copied: "Copied",
  share_copy_failed: "Couldn't copy the link. Select it and copy it yourself.",
  share_create_failed: "Couldn't create the link. Please try again.",
  share_output_not_ready: "Only a finished output can be shared.",
  share_not_allowed: "This output can't be shared publicly.",
  share_link_label: "Public link",
  share_read_only: "Shared read-only",
  share_expires_on: (date: string) => `expires ${date}`,
  share_never_expires: "never expires",
  share_manage_links: "Manage or revoke public links",
  // Quiz.
  quiz_previous: "Previous",
  quiz_next: "Next",
  quiz_finish: "Finish",
  quiz_skip: "Skip",
  quiz_correct_answer: "Correct answer",
  quiz_incorrect_answer: "Incorrect answer",
  quiz_right: "That's right!",
  quiz_not_quite: "Not quite",
  quiz_explanation: "Explanation",
  // Mind map.
  mind_map: "Mind map",
  mind_map_controls: "Mind map controls",
  mind_map_expand_all: "Expand all",
  mind_map_collapse_all: "Collapse all",
  mind_map_zoom_in: "Zoom in",
  mind_map_zoom_out: "Zoom out",
  mind_map_fit: "Fit to screen",
  mind_map_download: "Download",
  mind_map_download_png: "Download as PNG",
  mind_map_download_svg: "Download as SVG",
  mind_map_expand_node: (label: string) => `Expand ${label}`,
  mind_map_collapse_node: (label: string) => `Collapse ${label}`,
  mind_map_ask_about: (label: string) => `Ask the chat about ${label}`,
  mind_map_unviewable: "This mind map can't be displayed. Download the PNG to open it.",
  mind_map_download_failed: "Couldn't create the image. Try again.",
  // Reset flashcard progress (the web's flashcard-actions.tsx, not in en.json).
  reset_title: "Reset flashcard progress?",
  reset_body: "This clears every “Needs review” and “Got it” mark for this deck.",
  reset_confirm: "Reset progress",
  reset_cancel: "Cancel",
  reset_action: "Reset flashcard progress",
} as const;
