// Which card a tool call gets (plan §2.3 "Tool cards"): the web's registry
// (tool-registry/registry.ts and BODY_TOOLS in assistant-message.tsx). An
// open approval is drawn by the approval chrome instead (hitl/ApprovalCard);
// a decided one by the tool's own result card; an unknown tool gets the
// generic card. Header-only tools (a specialist's task, the link previews)
// draw nothing here: their step line in the trace is their whole card.
import type { AgentAction } from "../../../lib/chat/actions";
import { isInterruptResult } from "../../../lib/chat/hitl";
import { NEXTCLOUD_CHANGE_TOOLS, NEXTCLOUD_PIM_TOOLS, parseNextcloudCard } from "../../../lib/chat/nextcloudCard";
import type { ToolCallPart } from "../../../lib/chat/parts";
import { readAddSources } from "../../../lib/chat/addSources";
import { draftIdOf } from "../../../lib/chat/mailDraftCard";
import { parsePageReaderCard } from "../../../lib/chat/pageReader";
import { HEADER_ONLY_TOOLS } from "../../../lib/chat/toolWords";
import { AutomationDraftCard } from "../../automations/chat/AutomationDraftCard";
import { draftedId } from "../../automations/chat/draftsApi";
import { AddSourcesCard } from "./AddSourcesCard";
import { ArtifactCard, DeliverableCard, ImageCard, OlderMediaCard } from "./ArtifactCards";
import { NextcloudChangeApproval } from "../nextcloud/NextcloudChangeApproval";
import { NextcloudResultCard } from "../nextcloud/NextcloudResultCard";
import { DriveCreateApproval, DriveResult, DriveTrashApproval } from "./DriveCards";
import { FigureCard } from "./FigureCard";
import { MailDraftToolCard } from "./MailDraftToolCard";
import { PageReaderCard } from "./PageReaderCard";
import { cardStatus, GenericToolCard, LegacyCard, MemoryCard, SandboxCard, VerifyCard } from "./SmallCards";

export function ToolCard({ part, turnRunning, action, onRevert, onSandboxDownload }: { part: ToolCallPart; turnRunning: boolean; action: AgentAction | null; onRevert?: (action: AgentAction) => Promise<void>; onSandboxDownload?: (path: string) => void }) {
  if (HEADER_ONLY_TOOLS.has(part.toolName)) return null;
  const status = cardStatus(part, turnRunning);
  // A decided approval, its decision written on the card but the tool's own answer not in yet: the tool's approval card in its decided state.
  if (isInterruptResult(part.result)) {
    const noop = () => {};
    switch (part.toolName) {
      case "create_google_drive_file":
        return <DriveCreateApproval part={part} result={part.result} onDecision={noop} />;
      case "delete_google_drive_file":
        return <DriveTrashApproval part={part} result={part.result} onDecision={noop} />;
      default:
        // Decided, so it fetches nothing: its head says Approved or Rejected.
        if (NEXTCLOUD_CHANGE_TOOLS.has(part.toolName)) return <NextcloudChangeApproval part={part} result={part.result} onDecision={noop} />;
        return <GenericToolCard part={part} status={status} action={action} onRevert={onRevert} />;
    }
  }
  switch (part.toolName) {
    case "create_automation": {
      // The tool asks for no approval: its draft's card is the approval. A
      // call that drafted nothing (a failure) is the generic card.
      const draftId = draftedId(part.result);
      return draftId ? <AutomationDraftCard key={draftId} draftId={draftId} testID={`automation-draft-${draftId}`} /> : <GenericToolCard part={part} status={status} action={action} onRevert={onRevert} />;
    }
    case "web_crawl":
    case "browse_page": {
      // The pages a finished call read. Anything else (running, failed as a
      // whole) is a step in the trace, never drawn here (timeline.ts isBodyTool).
      const card = parsePageReaderCard(part.result);
      return card ? <PageReaderCard card={card} /> : null;
    }
    case "draft_email": {
      // The stored draft, Send and Discard. A call that drafted nothing is a
      // step in the trace with the reason, as on the web.
      const draftId = draftIdOf(part.result);
      return draftId ? <MailDraftToolCard draftId={draftId} /> : null;
    }
    case "update_memory":
      return <MemoryCard part={part} status={status} />;
    case "add_sources": {
      // A finished call whose answer reads as one; anything else (running,
      // failed, a shape this build does not know) is the generic card.
      const added = status === "completed" ? readAddSources(part.result) : null;
      return added ? <AddSourcesCard result={added} /> : <GenericToolCard part={part} status={status} action={action} onRevert={onRevert} />;
    }
    case "execute":
    case "execute_code":
      return <SandboxCard part={part} status={status} onDownload={onSandboxDownload} />;
    case "verify_artifact":
      return <VerifyCard part={part} status={status} />;
    case "create_google_drive_file":
    case "delete_google_drive_file":
      return status === "completed" ? <DriveResult part={part} /> : <GenericToolCard part={part} status={status} action={action} onRevert={onRevert} />;
    case "draw_figure":
      // A chart or diagram drawn by the server as SVG (lib/chat/figures.ts); nothing while it runs or when refused.
      return <FigureCard part={part} />;
    // An older chat's generated picture, kept by its artifact: chats no longer make them, but saved answers still show theirs.
    case "generate_image":
    case "display_image":
      return <ImageCard part={part} status={status} />;
    case "save_artifact":
      return <ArtifactCard part={part} />;
    case "enqueue_deliverable_job":
      return <DeliverableCard part={part} status={status} />;
    case "generate_podcast":
      return <OlderMediaCard part={part} status={status} />;
    case "generate_report":
    case "generate_resume":
      return <LegacyCard />;
    default: {
      if (NEXTCLOUD_PIM_TOOLS.has(part.toolName)) {
        // What a finished call read or changed. Anything else (running,
        // failed) is a step in the trace, never drawn here (timeline.ts isBodyTool).
        const card = parseNextcloudCard(part.result);
        return card ? <NextcloudResultCard card={card} /> : null;
      }
      return <GenericToolCard part={part} status={status} action={action} onRevert={onRevert} />;
    }
  }
}
