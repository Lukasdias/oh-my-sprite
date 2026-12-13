import { RuntimeLoader, useRive } from "@rive-app/react-canvas";
import { useLayoutEffect } from "react";
import scene from "./ember.riv?url";
import wasm from "@rive-app/canvas/rive.wasm?url";
import mark from "./ember.svg?url";

RuntimeLoader.setWasmUrl(wasm);
RuntimeLoader.setWasmFallbackUrl(null);

export default function Ember({
  header,
  onReady,
  onFailure,
}: {
  header: boolean;
  onReady: () => void;
  onFailure: () => void;
}) {
  const { rive, RiveComponent } = useRive({
    src: scene,
    stateMachine: "Wake",
    autoBind: true,
    onLoad: onReady,
    onLoadError: onFailure,
    autoplay: true,
  });
  useLayoutEffect(() => {
    const mode = rive?.viewModelInstance?.boolean("header");
    if (mode) mode.value = header;
  }, [rive, header]);
  return (
    <>
      {!rive && <img src={mark} alt="" />}
      <RiveComponent />
    </>
  );
}
