// Flashcards (plan §2.5), the web's flashcards-viewer.tsx natively: the
// deck's title and how many cards remain, the card (tap to reveal the
// answer; a hint under the question), a progress bar, Previous and Next,
// Needs review and Got it (each with its count), Shuffle, Reset progress
// (confirmed in a sheet, ResetFlashcardsSheet.tsx), and Explain. A
// mark moves on to the next card and goes to the server through the outbox
// (studyMutations.ts); the server's state opens the deck at the first card
// not yet marked. Everything is read out: the face shown, each mark, the
// deck complete.
import { useEffect, useState } from "react";
import { AccessibilityInfo, Pressable, ScrollView, View } from "react-native";

import { flashcardExplainMessage } from "../../../lib/studio/explain";
import { type FlashcardDeck, flashcardDeckSchema, type FlashcardStudyState, firstUnseenCard, flashcardProgressCounts, normalizeFlashcardStudyState, shuffledCardOrder } from "../../../lib/studio/flashcards";
import { WORDS } from "../../../lib/studio/labels";
import { type ArtifactManifest, primaryFile, STUDY_MAX_VIEWER_BYTES } from "../../../lib/studio/manifest";
import { Button } from "../../../ui/Button";
import { feel } from "../../../ui/haptics";
import { IconButton } from "../../../ui/IconButton";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space, TOUCH } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { openSheet } from "../../sheets/catalog";
import type { StudioScope } from "../queries";
import { useFlashcardProgress } from "../studyMutations";
import { useArtifactContent } from "../useArtifactContent";
import { StudyText } from "./StudyText";

const say = (text: string) => AccessibilityInfo.announceForAccessibility(text);

export function FlashcardsViewer({ scope, manifest, onExplain }: { scope: StudioScope; manifest: ArtifactManifest; onExplain?: (message: string) => void }) {
  const st = useStyles();
  const primary = primaryFile(manifest);
  const loaded = useArtifactContent<FlashcardDeck>(manifest.artifact_id, manifest.generation, primary, STUDY_MAX_VIEWER_BYTES, (text) => flashcardDeckSchema.parse(JSON.parse(text)));
  const waiting = useDelayedFlag(loaded.status === "loading");
  if (loaded.status === "loading") {
    return waiting ? (
      <Text tone="muted" style={st.pad} accessibilityLiveRegion="polite" testID="flashcards-loading">
        Loading flashcards…
      </Text>
    ) : null;
  }
  if (loaded.status === "error") {
    // A read that failed or got no answer (lib/api/client.ts, READ_ANSWER_MS) is tried again from here.
    return (
      <View style={[st.pad, { gap: space[3], alignItems: "flex-start" }]}>
        <Text tone="danger" testID="flashcards-error">
          {"This flashcard deck can't be displayed."}
        </Text>
        <Button small kind="secondary" icon="retry" label={WORDS.try_again} onPress={loaded.retry} testID="flashcards-retry" />
      </View>
    );
  }
  return <Deck scope={scope} manifest={manifest} deck={loaded.value} onExplain={onExplain} />;
}

function Deck({ scope, manifest, deck, onExplain }: { scope: StudioScope; manifest: ArtifactManifest; deck: FlashcardDeck; onExplain?: (message: string) => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const progress = useFlashcardProgress({ scope, artifactId: manifest.artifact_id, generation: manifest.generation });
  const fromServer = normalizeFlashcardStudyState(manifest.flashcard_study_state, manifest.generation, deck.cards.length);
  // The server's state lands in local state (the manifest is read again every few seconds); a mark made here shows at once.
  const [state, setState] = useState<FlashcardStudyState>(fromServer);
  const [seen, setSeen] = useState(manifest.flashcard_study_state);
  if (seen !== manifest.flashcard_study_state) {
    setSeen(manifest.flashcard_study_state);
    setState(fromServer);
  }
  const [position, setPosition] = useState(() => firstUnseenCard(fromServer));
  const [revealed, setRevealed] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    if (announcement) say(announcement);
  }, [announcement]);

  const cardIndex = state.order[position] ?? position;
  const card = deck.cards[cardIndex];
  const counts = flashcardProgressCounts(state, deck.cards.length);
  const currentMark = state.marks[String(cardIndex)];
  const total = deck.cards.length;

  const move = (offset: number) => {
    const next = position + offset;
    if (next < 0 || next >= total) return;
    feel("choice");
    setPosition(next);
    setRevealed(false);
    setAnnouncement(`Card ${next + 1} of ${total}`);
  };
  const flip = () => {
    feel("choice");
    setRevealed((r) => !r);
    setAnnouncement(revealed ? "Question shown" : "Answer revealed");
  };
  const mark = (value: "good" | "again") => {
    feel(value === "good" ? "approve" : "choice");
    setState(progress.mark(state, cardIndex, value));
    const next = position + 1;
    if (next >= total) {
      setAnnouncement(value === "good" ? "Marked as got it. Deck complete" : "Marked needs review. Deck complete");
    } else {
      setPosition(next);
      setRevealed(false);
      setAnnouncement(`${value === "good" ? "Marked as got it" : "Marked needs review"}. Card ${next + 1} of ${total}`);
    }
  };
  const shuffle = () => {
    feel("choice");
    setState(progress.shuffle(state, shuffledCardOrder(total)));
    setPosition(0);
    setRevealed(false);
    setAnnouncement("Cards shuffled");
  };
  const reset = () => {
    setState(progress.reset(state));
    setPosition(0);
    setRevealed(false);
    setAnnouncement("Progress reset. Card 1 of " + total);
  };
  const marked = counts.remembered + counts.missed > 0;
  const fraction = (position + 1) / total;

  return (
    <ScrollView contentContainerStyle={st.body} testID="viewer-flashcards">
      <View style={st.topRow}>
        <Text variant="small" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
          {deck.title}
        </Text>
        <Text variant="small" tone="muted" testID="flashcards-remaining">
          {counts.unseen} remaining
        </Text>
      </View>
      <Pressable
        testID="flashcard"
        accessibilityRole="button"
        accessibilityLabel={revealed ? "Show question" : "Reveal answer"}
        accessibilityHint={revealed ? `Answer: ${card.back_text}` : `Question: ${card.front_text}`}
        onPress={flip}
        style={[st.card, { backgroundColor: revealed ? colors.panel : colors.card, borderColor: colors.border }]}
      >
        <View style={st.faceHead}>
          <Text variant="caption" tone="muted" style={{ letterSpacing: 1 }}>
            {revealed ? "ANSWER" : "QUESTION"}
          </Text>
          <Text variant="caption" tone="muted" testID="flashcards-position">
            {position + 1} / {total}
          </Text>
        </View>
        <StudyText content={revealed ? card.back_text : card.front_text} testID={revealed ? "flashcard-back" : "flashcard-front"} />
        {!revealed && card.hint_text ? (
          <View style={[st.hint, { borderTopColor: colors.border }]}>
            <Text variant="small" tone="muted">
              Hint:{" "}
            </Text>
            <StudyText content={card.hint_text} variant="small" />
          </View>
        ) : null}
        {revealed && currentMark ? (
          <Text variant="caption" tone="muted" style={{ marginTop: space[3] }} testID="flashcard-mark">
            Current mark: {currentMark === "good" ? "Got it" : "Needs review"}
          </Text>
        ) : null}
        {!revealed ? (
          <Text variant="caption" tone="muted" style={st.seeAnswer} accessibilityElementsHidden>
            See answer
          </Text>
        ) : null}
      </Pressable>
      <View style={[st.track, { backgroundColor: colors.border }]} accessibilityRole="progressbar" accessibilityLabel="Deck progress" accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }} testID="flashcards-progress">
        <View style={[st.fill, { width: `${fraction * 100}%`, backgroundColor: colors.mutedFg }]} />
      </View>
      <View style={st.controls}>
        <IconButton icon="arrowLeft" label="Previous card" onPress={() => move(-1)} disabled={position === 0} testID="flashcards-previous" />
        <Pressable testID="flashcards-again" accessibilityRole="button" accessibilityLabel={`Needs review, ${counts.missed} ${counts.missed === 1 ? "card" : "cards"}`} onPress={() => mark("again")} style={[st.markButton, { backgroundColor: "#b91c1c" }]}>
          <Text variant="label" style={{ color: "#fff" }}>
            {counts.missed} ✕
          </Text>
        </Pressable>
        <Pressable testID="flashcards-good" accessibilityRole="button" accessibilityLabel={`Got it, ${counts.remembered} ${counts.remembered === 1 ? "card" : "cards"}`} onPress={() => mark("good")} style={[st.markButton, { backgroundColor: "#047857" }]}>
          <Text variant="label" style={{ color: "#fff" }}>
            {counts.remembered} ✓
          </Text>
        </Pressable>
        <IconButton icon="shuffle" label="Shuffle cards" onPress={shuffle} testID="flashcards-shuffle" />
        <IconButton icon="arrowRight" label="Next card" onPress={() => move(1)} disabled={position === total - 1} testID="flashcards-next" />
      </View>
      <View style={st.footer}>
        {onExplain ? <Button small kind="outline" icon="studio" label={WORDS.explain} accessibilityHint={WORDS.explain_flashcard_label} onPress={() => onExplain(flashcardExplainMessage({ front: card.front_text, back: card.back_text }))} testID="flashcards-explain" /> : null}
        <Button small kind="ghost" icon="retry" label={WORDS.reset_confirm} accessibilityHint={WORDS.reset_action} disabled={!marked} onPress={() => openSheet("flashcards-reset", { onConfirm: reset })} testID="flashcards-reset-open" />
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles(() => ({
  pad: { padding: gutter },
  body: { padding: gutter, gap: space[4], paddingBottom: space[8] },
  topRow: { flexDirection: "row", gap: space[3], justifyContent: "space-between" },
  card: { minHeight: 240, borderWidth: 1, borderRadius: radius.lg, padding: space[5], justifyContent: "center", gap: space[3] },
  faceHead: { flexDirection: "row", justifyContent: "space-between" },
  hint: { borderTopWidth: 1, paddingTop: space[3], marginTop: space[2] },
  seeAnswer: { textAlign: "center", marginTop: space[2] },
  track: { height: 6, borderRadius: 3, overflow: "hidden", alignSelf: "center", width: "80%" },
  fill: { height: 6 },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[2] },
  footer: { flexDirection: "row", justifyContent: "center", gap: space[2], flexWrap: "wrap" },
  markButton: { minHeight: TOUCH - 8, minWidth: 56, borderRadius: radius.sm, paddingHorizontal: space[3], alignItems: "center", justifyContent: "center" },
}));
