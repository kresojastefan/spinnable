import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ItemScreen } from "@/components/ItemScreen";
import { viewItem } from "@/lib/generator";
import { getItem, listItems, listProjects } from "@/lib/store";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await getItem((await params).id);
  return { title: item ? `${item.name} in 3D` : "Model not found", robots: { index: false } };
}

export default async function ItemPage({ params }: Props) {
  const item = await getItem((await params).id);
  if (!item) notFound();
  return <ItemScreen key={item.id} initialItem={await viewItem(item)} initialItems={await Promise.all((await listItems()).map(viewItem))} projects={(await listProjects()).sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }))} />;
}
