"use client";

import flagsmith from "@flagsmith/flagsmith";
import { FlagsmithProvider } from "@flagsmith/flagsmith/react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { FlagsmithDiagnostic, observeDiagnosticDelivery } from "@/components/flagsmith-diagnostic";
import { createActivationDelivery } from "@/lib/activation-delivery";
import { getAnonymousIdentity } from "@/lib/anonymous-identity";

const environmentKey = process.env.NEXT_PUBLIC_FLAGSMITH_ENVIRONMENT_KEY?.trim();
const showDiagnostic = process.env.NODE_ENV === "development";
const conversionDelivery = environmentKey && createActivationDelivery(
  environmentKey,
  showDiagnostic ? observeDiagnosticDelivery : (input, options) => fetch(input, options),
);
type Connection = "unconfigured" | "loading" | "ready" | "error";
const initialConnection: Connection = environmentKey ? "loading" : "unconfigured";
const ConnectionContext = createContext<Connection>(initialConnection);
const initializationAttempts = 4;

let initialization: Promise<string> | undefined;

async function initialize(environmentID: string) {
  const identity = await getAnonymousIdentity();
  await flagsmith.init({
    environmentID,
    identity,
    enableEvents: true,
    ...(conversionDelivery ? { fetch: conversionDelivery.fetch } : {}),
  });
  return identity;
}

function ensureInitialized(environmentID: string) {
  // Share in-flight and successful init across mounts, but allow a failed init to recover.
  return initialization ??= initialize(environmentID).catch((error) => {
    initialization = undefined;
    throw error;
  });
}

export function AppFlagsmithProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<Connection>(initialConnection);

  useEffect(() => {
    if (!environmentKey) return;
    const key = environmentKey;
    let active = true;
    let connected = false;
    let inFlight = false;
    let wentOffline = navigator.onLine === false;
    let failures = 0;
    let retryAt = 0;
    let timer: number | undefined;
    let stopDelivery: (() => void) | undefined;

    function connect() {
      if (!active || connected || inFlight || failures >= initializationAttempts) return;
      window.clearTimeout(timer);
      if (navigator.onLine === false && !initialization) {
        wentOffline = true;
        setConnection("error");
        return;
      }
      const delay = retryAt - performance.now();
      if (delay > 0) {
        timer = window.setTimeout(connect, delay);
        return;
      }

      inFlight = true;
      void ensureInitialized(key).then(
        (identity) => {
          if (!active) return;
          connected = true;
          setConnection("ready");
          if (conversionDelivery) stopDelivery = conversionDelivery.start(identity);
        },
        () => {
          if (!active) return;
          inFlight = false;
          failures += 1;
          retryAt = performance.now() + 1000 * 2 ** (failures - 1);
          setConnection("error");
          connect();
        },
      );
    }

    function reconnect() {
      if (wentOffline && navigator.onLine !== false) {
        wentOffline = false;
        failures = 0;
      }
      connect();
    }

    function pause() {
      wentOffline = true;
      window.clearTimeout(timer);
      if (!connected) setConnection("error");
    }

    window.addEventListener("online", reconnect);
    window.addEventListener("offline", pause);
    queueMicrotask(connect);

    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", pause);
      stopDelivery?.();
    };
  }, []);

  return (
    <FlagsmithProvider flagsmith={flagsmith}>
      <ConnectionContext.Provider value={connection}>
        {children}
        {showDiagnostic && <FlagsmithDiagnostic connection={connection} />}
      </ConnectionContext.Provider>
    </FlagsmithProvider>
  );
}

export function useFlagsmithConnection() {
  return useContext(ConnectionContext);
}
