import { tellUs } from "@/lib/tell-us";

/** The address is read on the press, since the page changes it as you move around. */
export function TellUs({ repo, said, className = "said-src" }: { repo: string; said: string; className?: string }) {
  return <p className={className}>Did we get this wrong? <a href="https://github.com/charan-rathore/IntelliRAG/issues/new" target="_blank" rel="noreferrer" onClick={(e) => { e.currentTarget.href = tellUs({ page: window.location.href, repo, said }); }}>Tell us what you expected</a>. We fix these first.</p>;
}
