import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/check')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div>Hello "/check"!</div>
}
