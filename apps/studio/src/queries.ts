import { queryOptions, skipToken } from "@tanstack/react-query";
import { request, split, type Version } from "./api";

const read = <T>(path: string, signal: AbortSignal) =>
  request<T>(path, undefined, false, signal);

export const optionsQuery = queryOptions({
  queryKey: ["studio", "options"],
  queryFn: ({ signal }) =>
    read<{ demo: boolean; provider: boolean }>("turn/options", signal),
});

export const historyQuery = queryOptions({
  queryKey: ["studio", "versions"],
  queryFn: ({ signal }) => read<Version[]>("versions", signal),
  refetchInterval: 10000,
  select(all) {
    const seen = new Set<string>();
    const visible = all.filter((v) => {
      const hash = v.output_sha256;
      const key = [v.concept_id ?? v.master_id ?? "", hash].join(":");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return { all, visible };
  },
});

export const imageQuery = (id?: string) =>
  queryOptions({
    queryKey: ["studio", "image", id],
    queryFn: id
      ? ({ signal }) => read<Blob>("images/" + id, signal)
      : skipToken,
    staleTime: Infinity,
  });

export const frameQuery = (
  id: string | undefined,
  blob: Blob | undefined,
  count: number,
) =>
  queryOptions({
    queryKey: ["studio", "image", id, "frames", count],
    queryFn: blob && id ? () => split(blob, count) : skipToken,
    staleTime: Infinity,
  });

export const originalQuery = (id?: string) =>
  queryOptions({
    queryKey: ["studio", "original", id],
    queryFn: id
      ? ({ signal }) => read<Blob>("images/" + id + "?original=true", signal)
      : skipToken,
    staleTime: Infinity,
  });
export const frontQuery = (id?: string) =>
  queryOptions({
    queryKey: ["studio", "front", id],
    queryFn: id
      ? ({ signal }) => read<Version>("turn/front/" + id, signal)
      : skipToken,
    staleTime: Infinity,
  });
