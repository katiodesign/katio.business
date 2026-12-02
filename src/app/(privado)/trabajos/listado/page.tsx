import WorkList from "../work-list";

type Params = {q?:string;status?:string;filter?:string;page?:string;from?:string;to?:string;payment?:string};
export default function WorksListPage({searchParams}: {searchParams: Promise<Params>}) {
  return <WorkList searchParams={searchParams} base="/trabajos/listado"/>;
}
