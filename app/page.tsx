import { connection } from "next/server";
import { Dashboard } from "@/components/Dashboard";
import { viewItem } from "@/lib/generator";
import { getPastCost, listItems, listProjects } from "@/lib/store";

export default async function Home() {
  await connection(); // read the models on every visit, not once at build time
  return <Dashboard initialItems={await Promise.all((await listItems()).map(viewItem))} initialProjects={await listProjects()} initialPastCost={await getPastCost()} />;
}
