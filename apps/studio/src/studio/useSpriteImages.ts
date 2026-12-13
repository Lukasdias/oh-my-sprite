import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { cell, isSheet, request, type Version } from "../api";
import { frameQuery, historyQuery, imageQuery, optionsQuery } from "../queries";

import { useUrl } from "./Controls";

export function useSpriteImages(
  version: Version | undefined,
  index: number,
  source?: Blob,
  drawing?: Blob,
) {
  const options = useQuery(optionsQuery);
  const [limit, setLimit] = useState(50);
  const versions = useQuery({
    ...historyQuery,
    queryKey: [...historyQuery.queryKey, String(limit)],
    queryFn: ({ signal }) =>
      request<Version[]>("versions?limit=" + limit, undefined, false, signal),
  });
  const configured = !!options.data?.provider;
  const list = versions.data ?? [];
  const sheet = !!version && isSheet(version);

  const img = useQuery(imageQuery(version?.id));
  const frames = useQuery(frameQuery(version?.id, img.data, sheet ? 8 : 1));
  const sourceUrl = useUrl(source),
    draftUrl = useUrl(drawing),
    stripUrl = useUrl(img.data);
  const frame = frames.data?.frames[index];
  const [width, height] = version ? cell(version) : [64, 96];
  return {
    options,
    limit,
    setLimit,
    versions,
    configured,
    list,
    sheet,
    img,
    frames,
    sourceUrl,
    draftUrl,
    stripUrl,
    frame,
    width,
    height,
  };
}
