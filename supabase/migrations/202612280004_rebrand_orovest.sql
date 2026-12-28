update public.platform_settings
set platform_name = 'Orovest',
    logo_url = '/orovest-logo.png',
    updated_at = now()
where id = true;
