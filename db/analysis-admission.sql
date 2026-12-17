BEGIN;

CREATE SCHEMA IF NOT EXISTS bys_admission;

CREATE TABLE IF NOT EXISTS bys_admission.attempt (
  id uuid PRIMARY KEY,
  client text NOT NULL,
  requested_at timestamptz NOT NULL,
  active_until timestamptz
);

CREATE TABLE IF NOT EXISTS bys_admission.ai_budget (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  reserved_microdollars integer NOT NULL DEFAULT 0 CHECK (reserved_microdollars >= 0)
);

INSERT INTO bys_admission.ai_budget (month)
VALUES (date_trunc('month', clock_timestamp() AT TIME ZONE 'UTC')::date)
ON CONFLICT (singleton) DO NOTHING;

CREATE OR REPLACE FUNCTION bys_admission.admit(
  request_id uuid, request_client text,
  global_window_ms integer, client_window_ms integer, lease_ms integer,
  global_limit integer, client_limit integer, global_concurrent integer, client_concurrent integer
)
RETURNS integer
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  checked_at timestamptz;
  global_window interval := global_window_ms * interval '1 ms';
  client_window interval := client_window_ms * interval '1 ms';
  retry_after integer;
BEGIN
  -- Serialize the small admission ledger across all workers, including when it is empty.
  PERFORM pg_advisory_xact_lock(1405948721);
  checked_at := clock_timestamp();

  DELETE FROM bys_admission.attempt WHERE requested_at <= checked_at - global_window;

  SELECT ceil(greatest(
    0,
    CASE WHEN count(*) >= global_limit
      THEN extract(epoch FROM min(requested_at) + global_window - checked_at) END,
    CASE WHEN count(*) FILTER (WHERE client = request_client AND requested_at > checked_at - client_window) >= client_limit
      THEN extract(epoch FROM
        min(requested_at) FILTER (WHERE client = request_client AND requested_at > checked_at - client_window)
        + client_window - checked_at) END,
    CASE WHEN count(*) FILTER (WHERE active_until > checked_at) >= global_concurrent
      THEN extract(epoch FROM min(active_until) FILTER (WHERE active_until > checked_at) - checked_at) END,
    CASE WHEN count(*) FILTER (WHERE client = request_client AND active_until > checked_at) >= client_concurrent
      THEN extract(epoch FROM min(active_until) FILTER (WHERE client = request_client AND active_until > checked_at) - checked_at) END
  ))::integer INTO retry_after
  FROM bys_admission.attempt;

  IF retry_after = 0 THEN
    INSERT INTO bys_admission.attempt (id, client, requested_at, active_until)
    VALUES (request_id, request_client, checked_at, checked_at + lease_ms * interval '1 ms');
  END IF;
  RETURN retry_after;
END;
$$;

CREATE OR REPLACE FUNCTION bys_admission.reserve_ai(amount integer, monthly_limit integer)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  budget bys_admission.ai_budget%ROWTYPE;
  current_month date;
  next_balance integer;
BEGIN
  SELECT * INTO budget FROM bys_admission.ai_budget WHERE singleton FOR UPDATE;
  IF NOT FOUND OR NOT budget.enabled THEN
    RETURN false;
  END IF;

  current_month := date_trunc('month', clock_timestamp() AT TIME ZONE 'UTC')::date;
  next_balance := amount + CASE WHEN budget.month = current_month THEN budget.reserved_microdollars ELSE 0 END;
  IF budget.month > current_month OR next_balance > monthly_limit THEN
    RETURN false;
  END IF;

  UPDATE bys_admission.ai_budget
  SET month = current_month, reserved_microdollars = next_balance
  WHERE singleton;
  RETURN true;
END;
$$;

COMMIT;
