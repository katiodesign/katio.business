import type { SearchParams } from "@/lib/search-params";
import WorkList from "../work-list";

export default function WorksListPage({searchParams}: {searchParams: Promise<SearchParams>}) {
  return <WorkList searchParams={searchParams} base="/trabajos/listado"/>;
}
