import { notFound } from "next/navigation";
import { interviewModes } from "@/lib/interview-mode";
export const metadata = { title: "Interview · Janaganana" };
export function generateStaticParams() {
  return interviewModes.map((mode) => ({ mode }));
}
export default async function Page({
  params,
}: {
  params: Promise<{ mode: string }>;
}) {
  const { mode } = await params;
  if (!interviewModes.some((allowed) => allowed === mode)) notFound();
  return null;
}
