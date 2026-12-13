import { ClipPreview } from "./ClipPreview";
import { ClipSettings } from "./ClipSettings";
import { FrameStrip } from "./FrameStrip";
import { useTimeline } from "./useTimeline";

export function Timeline(props: Parameters<typeof useTimeline>[0]) {
  const model = useTimeline(props);
  const { working } = model;
  return (
    <fieldset className="clip-work" disabled={working} aria-busy={working}>
      <ClipPreview {...model.clipPreview} />
      <ClipSettings {...model.clipSettings} />
      <FrameStrip {...model.frameStrip} />
    </fieldset>
  );
}
