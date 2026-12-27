-- Allow short videos in Community posts and stories: MP4, WebM and MOV up to 20 MB, next to pictures.
-- Who may upload where does not change: members, into their own folder.
update storage.buckets
   set allowed_mime_types = array['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime'],
       file_size_limit = 20971520
 where id = 'community';
