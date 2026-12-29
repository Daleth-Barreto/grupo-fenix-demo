-- La Biblioteca de Medios no podía borrar archivos: Storage necesita leer la fila
-- (SELECT) para poder borrarla, y el bucket `media` solo tenía políticas de INSERT y DELETE.
-- remove() respondía sin error pero no borraba nada. Las imágenes siguen siendo públicas
-- por su URL (bucket público); esta política solo deja al staff listarlas y borrarlas.
drop policy if exists "media: leer staff" on storage.objects;
create policy "media: leer staff" on storage.objects for select to authenticated
  using (bucket_id = 'media' and public.is_admin_or_instructor());
