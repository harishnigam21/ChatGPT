"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useDispatch } from "react-redux";
import { AppDispatch } from "@/app/redux/store";
import { setLoginStatus } from "@/app/redux/slices/User";
import { loginSwitch } from "@/app/redux/slices/Popup";

let pendingRefresh: Promise<Response> | undefined;

function refreshSession() {
  pendingRefresh ??= fetch("/api/auth/refresh", {
    method: "POST",
    headers: { "X-Session-Refresh": "1" },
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
};
export type RequestFn<T = unknown> = (
  url: string,
  method?: string,
  body?: unknown,
  customHeaders?: Record<string, string>,
  redirect?: boolean,
  retry?: boolean,
) => Promise<ApiResponse<T>>;

const useApi = <T = unknown>() => {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);

  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();

  const handleGlobalStatus = useCallback(
    (statusCode: number) => {
      if (statusCode === 401) {
        dispatch(setLoginStatus("unauthenticated"));
        dispatch(loginSwitch(true));
      }
    },
    [router, dispatch],
  );

  const sendRequest = useCallback(
    async (
      url: string,
      method: string = "GET",
      body: unknown = null,
      customHeaders: Record<string, string> = {},
      redirect: boolean = true,
      retry: boolean = true, // prevent infinite loop
    ): Promise<ApiResponse<T>> => {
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
        const modResponse = await response.json();
        if (modResponse.issue && modResponse.issue == "not verified") {
          dispatch(loginSwitch(true));
        }
        if (
          response.status === 401 &&
          ["token expired", "invalid token", "not authenticated", "token not active"].includes(modResponse.issue) &&
          retry
        ) {
          try {
            const refreshRes = await refreshSession();
            if (!refreshRes.ok) {
              if (refreshRes.status === 401) handleGlobalStatus(401);
              return {
                success: false,
                data: null,
                status: refreshRes.status,
                error: refreshRes.status === 401 ? "Session expired" : "Session refresh unavailable",
              };
            }
            return await sendRequest(
              url,
              method,
              body,
              customHeaders,
              redirect,
              false,
            );
          } catch (err) {
            console.error(err);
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
            error: modResponse.message || "Request failed",
          };
        }

        setData(modResponse);

        return {
          success: true,
          data: modResponse,
          status: response.status,
        };
      } catch (err: unknown) {
        const internalErrorStatus = 500;
        setStatus(internalErrorStatus);

        let errorMessage = "Unexpected error";

        if (err instanceof Error) {
          errorMessage = err.message;
        }

        setError(errorMessage);

        if (redirect) {
          handleGlobalStatus(internalErrorStatus);
        }

        return {
          success: false,
          data: null,
          error: errorMessage,
          status: internalErrorStatus,
        };
      } finally {
        setLoading(false);
      }
    },
    [handleGlobalStatus, dispatch, router],
  );

  return { data, loading, error, status, sendRequest };
};

export default useApi;
