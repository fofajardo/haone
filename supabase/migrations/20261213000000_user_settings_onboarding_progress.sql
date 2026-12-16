alter table public.user_settings
  add column onboarding_progress jsonb not null default '{}'::jsonb,
  add constraint user_settings_onboarding_progress_object
    check (jsonb_typeof(onboarding_progress) = 'object');

create function public.save_onboarding_progress(
  p_instance_key text,
  p_change jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_resident_id uuid := public.current_user_id();
  v_instance_key text := btrim(p_instance_key);
  v_change_type text := p_change ->> 'type';
  v_task_id text;
  v_status text;
  v_progress jsonb;
  v_profile jsonb;
  v_tasks jsonb;
  v_task jsonb;
begin
  if v_resident_id is null then
    raise exception 'A signed-in resident is required.'
      using errcode = '42501';
  end if;

  if v_instance_key is null or v_instance_key = '' then
    raise exception 'An onboarding instance key is required.'
      using errcode = '22023';
  end if;

  if jsonb_typeof(p_change) is distinct from 'object' then
    raise exception 'An onboarding change object is required.'
      using errcode = '22023';
  end if;

  -- A resident may not have saved any settings yet.
  insert into public.user_settings (resident_id)
  values (v_resident_id)
  on conflict (resident_id) do nothing;

  -- Lock before reading so simultaneous saves merge into the latest progress.
  select onboarding_progress
    into v_progress
    from public.user_settings
    where resident_id = v_resident_id
    for update;

  v_profile := v_progress -> v_instance_key;
  if jsonb_typeof(v_profile) is distinct from 'object' then
    v_profile := '{}'::jsonb;
  end if;

  v_tasks := v_profile -> 'tasks';
  if jsonb_typeof(v_tasks) is distinct from 'object' then
    v_tasks := '{}'::jsonb;
  end if;

  if v_change_type in ('visitLink', 'setTaskStatus') then
    v_task_id := btrim(p_change ->> 'taskId');

    if jsonb_typeof(p_change -> 'taskId') is distinct from 'string'
      or v_task_id = '' then
      raise exception 'A task ID is required.'
        using errcode = '22023';
    end if;

    v_task := v_tasks -> v_task_id;
    if jsonb_typeof(v_task) is distinct from 'object' then
      v_task := '{}'::jsonb;
    end if;

    if v_change_type = 'visitLink' then
      v_task := v_task || jsonb_build_object('linkVisited', true);
    else
      v_status := p_change ->> 'status';

      if v_status is null or v_status not in ('completed', 'skipped') then
        raise exception 'Task status must be completed or skipped.'
          using errcode = '22023';
      end if;

      -- A skip from another device must not undo a completed task.
      if (v_task ->> 'status') is distinct from 'completed' then
        v_task := v_task || jsonb_build_object('status', v_status);
      end if;
    end if;

    v_tasks := jsonb_set(v_tasks, array[v_task_id], v_task);

  elsif v_change_type = 'setMinimized' then
    if jsonb_typeof(p_change -> 'minimized') is distinct from 'boolean' then
      raise exception 'Minimized must be a boolean.'
        using errcode = '22023';
    end if;

    v_profile := v_profile || jsonb_build_object(
      'minimized', p_change -> 'minimized'
    );

  elsif v_change_type = 'dismiss' then
    if jsonb_typeof(p_change -> 'requiredTaskIds') is distinct from 'array' then
      raise exception 'Required task IDs must be an array.'
        using errcode = '22023';
    end if;

    if exists (
      select 1
      from jsonb_array_elements(p_change -> 'requiredTaskIds') as ids(item)
      where jsonb_typeof(item) <> 'string' or btrim(item #>> '{}') = ''
    ) then
      raise exception 'Required task IDs must be non-empty strings.'
        using errcode = '22023';
    end if;

    v_profile := v_profile || jsonb_build_object(
      'dismissedAt', now(),
      'dismissedRequiredTaskIds', p_change -> 'requiredTaskIds'
    );

  else
    raise exception 'Unsupported onboarding change.'
      using errcode = '22023';
  end if;

  v_profile := jsonb_set(v_profile, '{tasks}', v_tasks);

  update public.user_settings
    set onboarding_progress = jsonb_set(
      v_progress,
      array[v_instance_key],
      v_profile
    )
    where resident_id = v_resident_id;

  return v_profile;
end;
$$;

revoke execute on function public.save_onboarding_progress(text, jsonb)
  from public, anon;

grant execute on function public.save_onboarding_progress(text, jsonb)
  to authenticated;
