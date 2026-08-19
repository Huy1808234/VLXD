import { fetchRbacAdministration } from './actions'
import { RbacWorkspace } from './RbacWorkspace'

export default async function RbacPage() {
  const data = await fetchRbacAdministration()
  return <RbacWorkspace data={data} />
}
