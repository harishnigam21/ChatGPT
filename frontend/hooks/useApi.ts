"use client";

import { useState, useCallback } from "react";
import { useDispatch } from "react-redux";
import { type AppDispatch, useAppSelector } from "@/app/redux/store";
import { setLoginStatus } from "@/app/redux/slices/User";
import { loginSwitch } from "@/app/redux/slices/Popup";
import { readReply, ReplyStreamError } from "@/utils/readReply";

let pendingRefresh: Promise<Response> | undefined;

function refreshSession() {
  pendingRefresh ??= fetch("/api/auth/refresh", {
    method: "POST",
    headers: { "X-Session-Refresh": "1" },
    signal: AbortSignal.timeout(8000),
  }).finally(() => {
    pendingRefresh = undefined;
  });
  return pendingRefresh;
}

export type ApiResponse<T> = {
  success: boolean;
  data: T | null;
  status: number;
  error?: string;
  code?: string;
  retryable?: boolean;
  retryAfterSeconds?: number;
};
export type RequestFn<T = unknown> = (
  url: string,
  method?: string,
  body?: unknown,
  customHeaders?: Record<string, string>,
  redirect?: boolean,
  retry?: boolean,
  signal?: AbortSignal,
  onDelta?: (delta: string) => void,
  onPhase?: (phase: "thinking" | "generating-image" | "saving") => void,
) => Promise<ApiResponse<T>>;

const useApi = <T = unknown>() => {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);

  const loginStatus = useAppSelector((store) => store.user.loginStatus);
  const dispatch = useDispatch<AppDispatch>();

  const handleGlobalStatus = useCallback(
    (statusCode: number) => {
      if (statusCode === 401) {
        dispatch(setLoginStatus(loginStatus === "unauthenticated" ? "unauthenticated" : "expired"));
        dispatch(loginSwitch(true));
      }
    },
    [loginStatus, dispatch],
  );

  const sendRequest = useCallback(
    async function request(
      url: string,
      method: string = "GET",
      body: unknown = null,
      customHeaders: Record<string, string> = {},
      redirect: boolean = true,
      retry: boolean = true,
      signal?: AbortSignal,
      onDelta?: (delta: string) => void,
      onPhase?: (phase: "thinking" | "generating-image" | "saving") => void,
    ): Promise<ApiResponse<T>> {
      setLoading(true);
      setError(null);
      setStatus(null);

      const updateUrl = `/${url}`;

      const makeRequest = async () => {
        const headers: Record<string, string> = {
          "X-Session-Request": "1",
          ...customHeaders,
        };

        if (!(body instanceof FormData)) {
          headers["Content-Type"] = "application/json";
        }

        return fetch(updateUrl, {
          method,
          headers,
          credentials: "include",
          signal: signal ?? AbortSignal.timeout(12_000),
          body:
            body instanceof FormData
              ? body
              : body
                ? JSON.stringify(body)
                : null,
        });
      };

      try {
        const response = await makeRequest();
        setStatus(response.status);
        const modResponse = response.ok && response.headers.get("content-type")?.includes("application/x-ndjson")
          ? await readReply<T>(response, onDelta, onPhase)
          : await response.json().catch(() => null);
        if (
          response.status === 401 &&
          ["token expired", "invalid token", "not authenticated", "token not active"].includes(modResponse?.issue) &&
          retry
        ) {
          try {
            const refreshRes = await refreshSession();
            if (!refreshRes.ok) {
              if (refreshRes.status === 401) handleGlobalStatus(401);
              else dispatch(setLoginStatus("unavailable"));
              return {
                success: false,
                data: null,
                status: refreshRes.status,
                error: refreshRes.status === 401 ? "Session expired" : "Session refresh unavailable",
              };
            }
            return await request(
              url,
              method,
              body,
              customHeaders,
              redirect,
              false,
              signal,
              onDelta,
              onPhase,
            );
          } catch (err) {
            console.error(err);
            dispatch(setLoginStatus("unavailable"));
            return {
              success: false,
              data: null,
              status: 503,
              error: "Session refresh unavailable",
            };
          }
        }

        if (redirect) handleGlobalStatus(response.status);

        if (!response.ok) {
          return {
            success: false,
            data: modResponse,
            status: response.status,
            code: typeof modResponse?.code === "string" ? modResponse.code : undefined,
            retryAfterSeconds: typeof modResponse?.retryAfterSeconds === "number" ? modResponse.retryAfterSeconds : undefined,
            retryable: typeof modResponse?.retryable === "boolean"
              ? modResponse.retryable
              : response.status >= 500 || [401, 408, 429].includes(response.status),
            error: modResponse?.message ||
              (response.status === 429 ? "Too many requests. Wait a moment and try again." : "Request failed"),
          };
        }

        if (modResponse === null && response.status !== 204) {
          return { success: false, data: null, status: 502, error: "Invalid API response" };
        }
        setData(modResponse);

        return {
          success: true,
          data: modResponse,
          status: response.status,
        };
      } catch (err: unknown) {
        const timedOut = err instanceof DOMException && err.name === "TimeoutError";
        const cancelled = err instanceof DOMException && err.name === "AbortError";
        const streamError = err instanceof ReplyStreamError ? err : null;
        const streamingRequest = customHeaders.Accept === "application/x-ndjson";
        const internalErrorStatus = streamError?.status ?? (timedOut ? 504 : cancelled ? 499 : 503);
        setStatus(internalErrorStatus);

        const errorMessage = timedOut ? "The request timed out. Please retry."
          : cancelled ? "Request stopped."
          : err instanceof TypeError
            ? (streamingRequest
              ? "The AI response stream was interrupted. Please retry."
              : "Couldn't reach the service. Check your connection and retry.")
          : err instanceof Error ? err.message : "Unexpected error";

        setError(errorMessage);

        if (redirect) {
          handleGlobalStatus(internalErrorStatus);
        }

        return {
          success: false,
          data: null,
          error: errorMessage,
          status: internalErrorStatus,
          code: streamError?.code,
          retryable: streamError?.retryable ?? true,
          retryAfterSeconds: streamError?.retryAfterSeconds,
        };
      } finally {
        setLoading(false);
      }
    },
    [handleGlobalStatus, dispatch],
  );

  return { data, loading, error, status, sendRequest };
};

export default useApi;
