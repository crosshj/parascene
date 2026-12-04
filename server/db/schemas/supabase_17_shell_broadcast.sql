-- Home topic signals. Replay only keeps broadcasts inserted by realtime.send.
-- A socket send or a REST broadcast is delivered live and then forgotten.
-- Apply before publish, unpublish, comment, article, and newbie writes can be caught up.

CREATE OR REPLACE FUNCTION public.prsn_shell_broadcast(p_topic text, p_kind text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, realtime
AS $$
BEGIN
	IF p_topic IS NULL OR btrim(p_topic) = '' OR p_kind IS NULL OR btrim(p_kind) = '' THEN
		RETURN;
	END IF;
	PERFORM realtime.send(
		jsonb_build_object('kind', btrim(p_kind)),
		'dirty',
		btrim(p_topic),
		true
	);
EXCEPTION WHEN OTHERS THEN
	RAISE WARNING 'shell broadcast failed: %', SQLERRM;
END;
$$;

REVOKE ALL ON FUNCTION public.prsn_shell_broadcast(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prsn_shell_broadcast(text, text) TO service_role;

COMMENT ON FUNCTION public.prsn_shell_broadcast(text, text) IS 'Parascene: one home invalidation signal. Payload is a kind, not a row. Service role only.';
