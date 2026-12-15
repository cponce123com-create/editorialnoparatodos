-- Normalización española independiente de la configuración regional de la base.
CREATE FUNCTION npt_fold(text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT lower(translate($1, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'))
$$;

-- Una omisión, inserción, sustitución o transposición adyacente.
CREATE FUNCTION npt_close(a text, b text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE AS $$
DECLARE
  i integer := 1;
  la integer := length(a);
  lb integer := length(b);
BEGIN
  IF la < 4 OR abs(la-lb)>1 THEN RETURN false; END IF;
  WHILE i<=least(la,lb) AND substr(a,i,1)=substr(b,i,1) LOOP
    i:=i+1;
  END LOOP;
  IF la>lb THEN RETURN substr(a,i+1)=substr(b,i); END IF;
  IF lb>la THEN RETURN substr(a,i)=substr(b,i+1); END IF;
  RETURN substr(a,i+1)=substr(b,i+1) OR
    (substr(a,i,2)=reverse(substr(b,i,2)) AND substr(a,i+2)=substr(b,i+2));
END
$$;
CREATE INDEX "Work_public_kind_created" ON "Work" ("kind","created" DESC,"id") WHERE "state"='PUBLISHED';
