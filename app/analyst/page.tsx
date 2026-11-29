import type { Metadata } from "next";
import { ExperimentAnalyst } from "@/components/experiment-analyst";
import { Workspace } from "@/components/workspace";

export const metadata: Metadata = { title: "Experiment Analyst · OnboardIQ" };

export default function AnalystPage() {
  return <Workspace><ExperimentAnalyst /></Workspace>;
}
