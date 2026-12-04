CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS description_embedding vector(1024);

CREATE TABLE IF NOT EXISTS public.policy_documents (
  org_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  title TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id,document_id)
);
CREATE TABLE IF NOT EXISTS public.policy_passages (
  org_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  passage_no INTEGER NOT NULL CHECK (passage_no > 0),
  content TEXT NOT NULL,
  embedding vector(1024) NOT NULL,
  PRIMARY KEY (org_id,document_id,passage_no),
  FOREIGN KEY (org_id,document_id) REFERENCES public.policy_documents(org_id,document_id) ON DELETE CASCADE
);

ALTER TABLE public.policy_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_documents FORCE ROW LEVEL SECURITY;
CREATE POLICY policy_documents_isolation ON public.policy_documents
  USING (org_id=current_setting('app.tenant_id',true))
  WITH CHECK (org_id=current_setting('app.tenant_id',true));

ALTER TABLE public.policy_passages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_passages FORCE ROW LEVEL SECURITY;
CREATE POLICY policy_passages_isolation ON public.policy_passages
  USING (org_id=current_setting('app.tenant_id',true))
  WITH CHECK (org_id=current_setting('app.tenant_id',true));

CREATE INDEX IF NOT EXISTS idx_policy_passages_embedding
  ON public.policy_passages USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_product_description_embedding
  ON public.products USING hnsw (description_embedding vector_cosine_ops)
  WHERE description_embedding IS NOT NULL;

GRANT SELECT,INSERT,UPDATE,DELETE ON public.policy_documents,public.policy_passages TO gearstock_app;
GRANT SELECT,UPDATE ON public.products TO gearstock_app;
