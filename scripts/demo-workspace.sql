-- Summit Ridge Builders demo company for a hosted Supabase project (mirrors scripts/seed.ts, incl. showcase extras).
-- Run once in the SQL editor or via MCP. Needs one provisioned workspace on the cleaning_home_services preset as
-- the source of the workflow graphs (they are the same for every preset). Staff are created as auth users with no
-- password, so nobody can sign in as them; manny@mvpwebsites.com is added as an owner if that user exists.
select setseed(0.42);
create or replace function pg_temp.pick(a text[]) returns text language sql volatile as $f$ select a[1 + floor(random() * array_length(a, 1))::int] $f$;
create or replace function pg_temp.ri(lo int, hi int) returns int language sql volatile as $f$ select lo + floor(random() * (hi - lo + 1))::int $f$;
create or replace function pg_temp.ld(off int default 0) returns date language sql stable as $f$ select (now() at time zone 'America/Los_Angeles')::date + off $f$;
create or replace function pg_temp.ago(d numeric, h int default 10) returns timestamptz language sql volatile as
$f$ select date_trunc('day', now() - make_interval(secs => d * 86400)) + make_interval(hours => h + 8, mins => floor(random() * 60)::int) $f$;
create or replace function pg_temp.mkuser(p_email text, p_name text) returns uuid language plpgsql as $f$
declare v uuid := gen_random_uuid();
begin
  if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'aud') then
    execute $q$insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('full_name', $3::text), now(), now(), '', '', '', '')$q$ using v, p_email, p_name;
  else
    insert into auth.users (id, email, raw_user_meta_data) values (v, p_email, jsonb_build_object('full_name', p_name));
  end if;
  return v;
end $f$;

do $demo$
declare
  tz constant text := 'America/Los_Angeles';
  co constant text := 'Summit Ridge Builders';
  ws uuid; src uuid; cat jsonb; owner uuid; reviewer uuid; estimator uuid; manny uuid;
  first_names text[] := array['Imran','Fiona','Daniel','Chloe','Peter','Owen','Priya','Marcus','Elena','Tyler','Grace','Hector','Nina','Ryan','Sofia','Caleb','Maya','Luis','Hannah','Derek','Aisha','Brandon','Olivia','Victor','Jasmine','Kevin','Rosa','Trevor','Megan','Andre'];
  last_names text[] := array['Shah','Grant','Okafor','Bennett','Walsh','Price','Nair','Johnson','Ramirez','Nguyen','Fisher','Castillo','Patel','Brooks','Delgado','Kim','Lopez','Carter','Hughes','Morales','Reed','Foster','Tran','Sullivan','Ortiz','Coleman','Bishop','Chavez','Lee','Harper'];
  sources text[] := array['website','meta_ads','google_lsa','missed_call','referral','whatsapp','website','meta_ads'];
  divs text[] := array['kitchen_remodels','bathroom_remodels','additions','adus','whole_home_remodels','commercial_ti'];
  div_labels text[] := array['Kitchen remodels','Bathroom remodels','Additions','ADUs','Whole-home remodels','Commercial TI'];
  cities text[] := array['San Francisco','Oakland','Daly City','San Mateo','Berkeley'];
  zips text[] := array['94110','94607','94015','94401','94704'];
  stage_mix text[] := array['new_enquiry','contacted','qualified','site_visit_booked','site_visit_done','quote_sent','negotiation','lost'];
  staff jsonb := '[["Priya","Nair","admin","Office manager"],["Sam","Whitaker","office","Estimator"],["Lena","Park","office","Project coordinator"],["Carlos","Mendez","field","Site manager"],["Dana","Ellis","field","Site manager"],["Mike","Odom","field","Crew lead"],["Tasha","Greene","field","Crew lead"],["Ben","Alvarez","field","Carpenter"],["Jake","Sorensen","field","Carpenter"],["Rita","Chou","office","Bookkeeper"],["Omar","Haddad","field","Electrician"],["Kara","Lindqvist","viewer","Accountant"]]';
  crews jsonb := '[["North crew",["Carlos Mendez","Ben Alvarez","Luis Ortega"]],["South crew",["Dana Ellis","Jake Sorensen","Reggie Banks"]],["Finish crew",["Mike Odom","Andre Fields"]],["Framing crew",["Tasha Greene","Omar Haddad","Wes Pruitt"]]]';
  wip jsonb := '[["Rear kitchen extension",0,18600000,62,"Mark & Jo Sutton",false],["Primary bath remodel",1,4800000,35,"The Fishers",false],["Backyard ADU",3,24500000,48,"Elena Ramirez",true],["Second-story addition",2,31200000,20,"Marcus Johnson",true],["Whole-home refresh",4,12900000,81,"Grace Hughes",false],["Dental office tenant improvement",5,16400000,55,"Bayview Dental Group",false]]';
  weights numeric[] := array[0.6,0.65,0.7,0.8,0.85,0.9,0.95,1.0,1.05,1.1,1.15,1.25];
  r jsonb; x jsonb; i int; j int; k int; m int; cnt int; n_contact int := 0;
  uid uuid; cid uuid; jid uuid; eid uuid; tid uuid; aid uuid; qid uuid; iid uuid; sid uuid;
  staff_ids uuid[] := '{}'; staff_names text[] := '{}';
  crew_lead jsonb := '{}'; field_first uuid;
  e_ids uuid[] := '{}'; e_contacts uuid[] := '{}'; e_names text[] := '{}'; e_src text[] := '{}'; e_created timestamptz[] := '{}';
  wip_jobs uuid[] := '{}'; wip_contacts uuid[] := '{}';
  nm text; srcv text; dv int; val bigint; month_total bigint; d timestamptz; created timestamptz; stg text; budget numeric; total bigint; st text;
  inv_no int := 1040; q_no int := 2030; sutton_inv uuid; amt bigint; paid bigint; due int; at timestamptz; last_at timestamptz;
  convos jsonb; first_nm text; body text; who text; human boolean;
  appt uuid; disc_q uuid; monday int;
  sub_names text[] := array['Golden Gate Electric','Mission Plumbing','Bay Drywall Pros','Cypress HVAC'];
  sub_trades text[] := array['Electrical','Plumbing','Drywall','HVAC'];
  sub_days int[] := array[20,140,210,95];
  suppliers text[] := array['Brookfield Timber','Bay Area Lumber Co.','Pacific Tile Supply'];
  ph text;
begin
  if exists (select 1 from workspaces where slug = 'summit-ridge') then raise exception 'summit-ridge already exists'; end if;
  src := (select id from workspaces where trade_preset = 'cleaning_home_services' order by created_at limit 1);

  insert into workspaces (slug, name, branding, trade_preset, timezone, service_area, quiet_hours, supervisor_mode, owner_display_name, plan_name, seat_limit, is_demo, settings, integrations)
  values ('summit-ridge', co,
    '{"app_name":"Summit Ridge Builders","app_subtitle":"Control center","logo_mark_url":null,"colors":{"sidebar_from":"#0B2A6B","sidebar_via":"#0E4FA8","sidebar_to":"#12A3B5","primary":"#1F5FE0","accent":"#7C5CFF","ai_badge":"#7C5CFF","chart_1":"#BFD3F7","chart_2":"#8FB4F2","chart_3":"#3E7BE6","chart_4":"#1F5FE0"},"radius":"16px","show_powered_by":true}',
    'general_contracting', tz, '{"center_zip":"94110","radius_miles":35,"zip_allowlist":[],"states":["CA"]}', '{"start":"21:00","end":"08:00"}',
    'autopilot', 'Jordan', 'Business plan', 20, true, '{"google_review_url":"https://g.page/r/summit-ridge/review"}',
    '{"twilio":{"phone_number":"+14155550100","whatsapp_sender":"+14155550100"}}')
  returning id into ws;

  -- Provision with the general contracting catalog; workflow graphs are the same for every preset.
  cat := jsonb_build_object(
    'divisions', '[{"key":"kitchen_remodels","label":"Kitchen remodels","color":"#1F5FE0"},{"key":"bathroom_remodels","label":"Bathroom remodels","color":"#12A3B5"},{"key":"additions","label":"Additions","color":"#7C5CFF","weather_sensitive":true},{"key":"adus","label":"ADUs","color":"#F5A524","weather_sensitive":true},{"key":"whole_home_remodels","label":"Whole-home remodels","color":"#22B573"},{"key":"commercial_ti","label":"Commercial TI","color":"#EF4444"}]'::jsonb,
    'terminology', '{"site_visit":"Site walk","job":"Project","field_team":"Field team","quote":"Proposal","customer":"Client"}'::jsonb,
    'qualification_questions', '[{"key":"name","prompt":"What''s your name?","type":"text","required":true},{"key":"zip","prompt":"What''s the ZIP code of the property?","type":"zip","required":true},{"key":"contact_channel","prompt":"What''s the best way to reach you: text, WhatsApp, email or a call?","type":"choice","options":["Text","WhatsApp","Email","Call"],"required":true},{"key":"timeline","prompt":"When are you hoping to get this done?","type":"choice","options":["ASAP","Within a month","1-3 months","3+ months","Just researching"],"required":true},{"key":"photos","prompt":"If it''s easy, could you send a couple of photos?","type":"photos","required":false},{"key":"project_type","prompt":"What kind of project is it?","type":"choice","options":["Kitchen remodels","Bathroom remodels","Additions","ADUs","Whole-home remodels","Commercial TI"],"required":true},{"key":"owns_property","prompt":"Do you own the property?","type":"boolean","required":true},{"key":"budget_range","prompt":"Do you have a rough budget range in mind?","type":"choice","options":["Under $25k","$25k-$75k","$75k-$150k","$150k+","Not sure yet"],"required":true},{"key":"has_plans","prompt":"Do you already have plans or architect drawings?","type":"boolean","required":false},{"key":"hoa_approval","prompt":"Will you need HOA approval?","type":"boolean","required":false}]'::jsonb,
    'stages', '[{"key":"new_enquiry","label":"New inquiry"},{"key":"contacted","label":"Contacted"},{"key":"qualified","label":"Qualified"},{"key":"site_visit_booked","label":"Site walk booked"},{"key":"site_visit_done","label":"Site walk done"},{"key":"quote_sent","label":"Quote sent"},{"key":"negotiation","label":"Negotiation"},{"key":"won","label":"Won","is_won":true},{"key":"in_progress","label":"In progress"},{"key":"completed","label":"Completed"},{"key":"review_requested","label":"Review requested"},{"key":"lost","label":"Lost","is_lost":true}]'::jsonb,
    'weather', '{"rules":{"rain_probability_pct":70,"wind_mph":30}}'::jsonb,
    'rules', '[{"key":"price_talk_handoff","label":"Send price talk to Jordan","description":"Agents stop and hand it to you","enabled":true,"config":{},"position":0},{"key":"max_unanswered","label":"Max 3 messages without a reply","description":"Then pause and try another channel","enabled":true,"config":{"max":3},"position":1},{"key":"quiet_hours","label":"Quiet hours 9pm to 8am","description":"Messages wait until the morning","enabled":true,"config":{"start":"21:00","end":"08:00"},"position":2},{"key":"ask_discount_late_fee","label":"Ask before any discount or late fee","description":"Always up to Jordan to decide","enabled":true,"config":{},"position":3},{"key":"circuit_breaker","label":"Pause an agent if errors pass 5%","description":"Supervisor alerts the first, then pauses","enabled":true,"config":{"threshold_pct":5,"window_hours":24,"min_runs":20},"position":4},{"key":"book_without_asking","label":"Book site walks without asking","description":"Inside working hours only","enabled":true,"config":{"working_hours_only":true},"position":5}]'::jsonb,
    'agents', (select jsonb_agg(jsonb_build_object('key', a.key, 'name', a.name, 'description', a.description,
        'instructions', case when a.key = 'supervisor' then '' else 'Speak like a friendly local builder. Keep messages short. Never give a fixed price before a site walk. Hand anything about money to Jordan.' end,
        'tone', case when a.key = 'supervisor' then 'professional' else 'friendly_local' end, 'model_tier', a.model_tier, 'color', a.color, 'icon', a.icon,
        'handoff_condition', a.handoff_condition, 'position', a.position, 'enabled', true) order by a.position)
      from agents a where a.workspace_id = src),
    'automations', (select jsonb_agg(jsonb_build_object('key', a.key, 'name', coalesce(p.nm, a.name), 'description', coalesce(p.ds, a.description), 'category', a.category,
        'agent_key', ag.key, 'icon', a.icon, 'color', a.color, 'enabled', a.key <> 'review_reply_drafts', 'minutes_saved_per_run', a.minutes_saved_per_run, 'position', a.position,
        'workflow', jsonb_build_object('name', coalesce(p.nm, w.name), 'description', w.description, 'trigger_type', w.trigger_type, 'trigger_config', w.trigger_config, 'graph', w.graph_json)) order by a.position)
      from automations a join agents ag on ag.id = a.agent_id join workflows w on w.id = a.workflow_id
      left join (values
        ('missed_call_text_back', null, 'Every missed call gets a text within 10 seconds, then AI qualifies the lead and books a site walk.'),
        ('whatsapp_ai_247', null, 'Answers questions in your tone, sends price guides and books free site walks from your business number.'),
        ('web_lead_intake', 'New lead → qualify → book site walk', 'Website, Meta and Google leads get an instant reply, qualification and site walk booking.'),
        ('quote_follow_up', 'Proposal follow-up sequence', 'Chases unsigned proposals at 2, 5 and 10 days, then stops and tells you.'),
        ('lost_quote_winback', 'Lost proposal win-back', '30 days after a lost proposal, asks if plans changed and offers a fresh site walk.'),
        ('survey_reminders', 'Site walk reminders + no-show rebook', null),
        ('quote_ready_review', 'Proposal ready for review', 'Notifies you when a proposal is submitted for review and nudges if it waits over 24h.')
      ) as p(key, nm, ds) on p.key = a.key
      where a.workspace_id = src));
  if cat->'agents' is null or jsonb_array_length(cat->'automations') <> 18 then raise exception 'catalog source incomplete'; end if;
  perform provision_workspace(ws, cat);
  update agents set description = replace(description, 'new enquiries', 'new inquiries'), instructions = replace(instructions, 'new enquiries', 'new inquiries') where workspace_id = ws;
  update workflows set graph_json = replace(graph_json::text, '"Stage: Enquiry"', '"Stage: Inquiry"')::jsonb,
    published_graph_json = replace(published_graph_json::text, '"Stage: Enquiry"', '"Stage: Inquiry"')::jsonb where workspace_id = ws;
  update workspaces set weather = coalesce(weather, '{}'::jsonb) || jsonb_build_object('lat', 37.76, 'lon', -122.42,
    'mock_forecast', jsonb_build_object(pg_temp.ld(1)::text, '{"rain_probability_pct":85,"wind_mph":18,"temp_min_f":52,"temp_max_f":60}'::jsonb)) where id = ws;

  -- People
  owner := pg_temp.mkuser('jordan@summitridge.example.com', 'Jordan Reyes');
  insert into workspace_members (workspace_id, user_id, role, display_name, title) values (ws, owner, 'owner', 'Jordan Reyes', 'Owner');
  for r in select * from jsonb_array_elements(staff) loop
    uid := pg_temp.mkuser(lower(r->>0) || '@summitridge.example.com', (r->>0) || ' ' || (r->>1));
    staff_ids := staff_ids || uid; staff_names := staff_names || ((r->>0) || ' ' || (r->>1));
    insert into workspace_members (workspace_id, user_id, role, display_name, title) values (ws, uid, (r->>2)::member_role, (r->>0) || ' ' || (r->>1), r->>3);
  end loop;
  reviewer := staff_ids[1]; estimator := staff_ids[2];
  manny := (select id from auth.users where email = 'manny@mvpwebsites.com');
  if manny is not null then
    insert into workspace_members (workspace_id, user_id, role, display_name, title) values (ws, manny, 'owner', 'Manny', 'Owner');
  end if;
  cnt := 0;
  for r in select * from jsonb_array_elements(crews) loop
    i := 0;
    for nm in select jsonb_array_elements_text(r->1) loop
      insert into field_team_members (workspace_id, user_id, full_name, role_title, phone, crew_name, active)
      values (ws, staff_ids[array_position(staff_names, nm)], nm, case when i = 0 then 'Crew lead' else 'Crew member' end,
              '+1415555' || right((1000 + cnt)::text, 4), r->>0, true) returning id into uid;
      if i = 0 then crew_lead := crew_lead || jsonb_build_object(r->>0, uid); end if;
      if cnt = 0 then field_first := uid; end if;
      i := i + 1; cnt := cnt + 1;
    end loop;
  end loop;

  -- Wins + completed projects over 12 months
  for m in reverse 11..0 loop
    month_total := round(140000000 * weights[12 - m] / 11.0);
    cnt := greatest(2, round(7 * weights[12 - m]));
    for i in 1..cnt loop
      val := round(((month_total::numeric / cnt) * (0.6 + random() * 0.8)) / 10000) * 10000;
      dv := pg_temp.ri(1, 6);
      nm := pg_temp.pick(first_names) || ' ' || pg_temp.pick(last_names);
      n_contact := n_contact + 1;
      d := make_timestamptz(extract(year from now())::int, extract(month from now())::int, 1, 18, 0, 0, 'UTC') - make_interval(months => m)
           + make_interval(days => (case when m = 0 then pg_temp.ri(1, greatest(1, extract(day from pg_temp.ld())::int)) else pg_temp.ri(1, 28) end) - 1);
      insert into contacts (workspace_id, type, full_name, email, phone, city, state, zip, sms_consent, division_key, source)
      values (ws, case when m > 2 then 'past_client' else 'client' end::contact_type, nm,
              trim(both '.' from regexp_replace(lower(nm), '[^a-z]+', '.', 'g')) || '@mail.example.com', '+1415555' || right((2000 + n_contact)::text, 4),
              pg_temp.pick(cities), 'CA', pg_temp.pick(zips), true, divs[dv], pg_temp.pick(sources)) returning id into cid;
      insert into jobs (workspace_id, contact_id, title, division_key, status, contract_value_cents, won_at, completed_at, progress_pct, weather_sensitive)
      values (ws, cid, regexp_replace(div_labels[dv], 's$', '') || ' for ' || split_part(nm, ' ', 2), divs[dv],
              case when m > 3 then 'completed' else 'scheduled' end::job_status, val, d, case when m > 3 then d + interval '60 days' end,
              case when m > 3 then 100 else 0 end, dv in (3, 4)) returning id into jid;
      insert into wins (workspace_id, job_id, contact_id, division_key, value_cents, won_on, recorded_by_user_id) values (ws, jid, cid, divs[dv], val, d::date, owner);
    end loop;
  end loop;

  -- Projects in progress + crews on site today
  i := 0;
  for r in select * from jsonb_array_elements(wip) loop
    i := i + 1;
    n_contact := n_contact + 1;
    insert into contacts (workspace_id, type, full_name, email, phone, city, state, zip, sms_consent, division_key, source)
    values (ws, 'client', r->>4, trim(both '.' from regexp_replace(lower(r->>4), '[^a-z]+', '.', 'g')) || '@mail.example.com', '+1415555' || right((2000 + n_contact)::text, 4),
            pg_temp.pick(cities), 'CA', pg_temp.pick(zips), true, divs[(r->>1)::int + 1], 'referral') returning id into cid;
    x := crews->((i - 1) % 4);
    insert into jobs (workspace_id, contact_id, title, division_key, status, contract_value_cents, budget_materials_cents, site_zip, start_date, end_date, progress_pct, weather_sensitive, lead_field_member_id, won_at)
    values (ws, cid, r->>0, divs[(r->>1)::int + 1], 'in_progress', (r->>2)::bigint, round((r->>2)::bigint * 0.32), '94110', pg_temp.ld(-pg_temp.ri(10, 60)), pg_temp.ld(pg_temp.ri(10, 60)),
            (r->>3)::int, (r->>5)::boolean, (crew_lead->>(x->>0))::uuid, pg_temp.ago(pg_temp.ri(20, 70))) returning id into jid;
    wip_jobs := wip_jobs || jid; wip_contacts := wip_contacts || cid;
    if i <= 4 then
      insert into job_assignments (workspace_id, job_id, field_member_id, work_date, task_label, outdoor)
      select ws, jid, f.id, pg_temp.ld(), pg_temp.pick(array['Framing','Drywall','Tile set','Rough-in','Install','Demo']), (r->>5)::boolean
      from field_team_members f where f.workspace_id = ws and f.crew_name = x->>0 on conflict do nothing;
      insert into job_updates (workspace_id, job_id, author_field_member_id, progress_pct, notes, photo_paths, created_at)
      values (ws, jid, (crew_lead->>(x->>0))::uuid, (r->>3)::int,
              pg_temp.pick(array['Cabinets hung, counters templated.','Framing inspection passed.','Tile set in shower, grout tomorrow.','Roof sheathing complete.']),
              array[ws::text || '/jobs/' || jid::text || '/placeholder-1.jpg'], pg_temp.ago(0, 7));
    end if;
  end loop;

  -- Inquiries: 46 in the last 7 days, 38 in the 7 before, 20 older
  for k in 1..104 loop
    if k <= 46 then created := now() - make_interval(secs => random() * 6.9 * 86400); stg := pg_temp.pick(array['new_enquiry','new_enquiry','contacted','qualified','site_visit_booked']);
    elsif k <= 84 then created := now() - make_interval(secs => (7 + random() * 6.9) * 86400); stg := pg_temp.pick(stage_mix);
    else created := now() - make_interval(secs => (14 + random() * 120) * 86400); stg := pg_temp.pick(stage_mix); end if;
    created := created - make_interval(hours => pg_temp.ri(0, 20));
    nm := pg_temp.pick(first_names) || ' ' || pg_temp.pick(last_names);
    srcv := pg_temp.pick(sources);
    n_contact := n_contact + 1;
    dv := pg_temp.ri(1, 6);
    insert into contacts (workspace_id, type, full_name, email, phone, city, state, zip, sms_consent, division_key, source, preferred_channel, created_at, last_inbound_at)
    values (ws, 'lead', nm, trim(both '.' from regexp_replace(lower(nm), '[^a-z]+', '.', 'g')) || '@mail.example.com', '+1415555' || right((2000 + n_contact)::text, 4),
            pg_temp.pick(cities), 'CA', pg_temp.pick(zips), true, divs[dv], srcv,
            (case srcv when 'website' then 'email' when 'whatsapp' then 'whatsapp' else 'sms' end)::channel_type, created, created) returning id into cid;
    budget := pg_temp.ri(8, 220) * 100000;
    insert into enquiries (workspace_id, contact_id, stage_id, division_key, summary, estimated_value_cents, budget_cents, qualification_score, qualified, in_service_area,
                           assigned_agent_id, first_response_seconds, created_at, lost_at, lost_reason)
    values (ws, cid, (select id from pipeline_stages where workspace_id = ws and key = stg), divs[dv], div_labels[dv] || ' inquiry', round(budget), round(budget * 0.9),
            pg_temp.ri(30, 95), case when stg not in ('new_enquiry', 'lost') then true end, random() > 0.1,
            (select id from agents where workspace_id = ws and key = 'lead_responder'), pg_temp.ri(4, 14), created,
            case when stg = 'lost' then created + interval '3 days' end,
            case when stg = 'lost' then pg_temp.pick(array['Went with another contractor','Budget','Project postponed']) end) returning id into eid;
    e_ids := e_ids || eid; e_contacts := e_contacts || cid; e_names := e_names || nm; e_src := e_src || srcv; e_created := e_created || created;
    if srcv = 'missed_call' then
      insert into call_logs (workspace_id, contact_id, from_number, to_number, status, missed, text_back_sent_at, created_at)
      values (ws, cid, '+14155552001', '+14155550100', 'no-answer', true, created + make_interval(secs => pg_temp.ri(4, 9)), created);
    end if;
  end loop;

  -- Inbox conversations
  convos := $j$[
    {"e":1,"ch":"whatsapp","st":"Qualifying","ag":"lead_responder","mins":5,"l":[["in","Hi, I'm looking at getting a quote for a kitchen remodel."],["ai","Hi {first}, thanks for reaching out to {co}! Happy to help. What's the ZIP code of the property?"],["in","94110"],["ai","Great, that's in our area. Could you send a couple of photos of the space? It helps us prepare for the visit."]]},
    {"e":2,"ch":"sms","st":"New lead","ag":"lead_responder","mins":52,"l":[["ai","Sorry we missed your call! This is {co}. How can we help?"],["in","Hey, wanted to ask about pricing for a project"]]},
    {"e":3,"ch":"email","st":"Site walk booked","ag":"scheduler","mins":99,"l":[["in","Thursday morning works for me."],["ai","Perfect, you're booked for your site walk on Thursday at 10:00 AM. See you then!"],["human","Looking forward to meeting you. I'll bring some samples."]]},
    {"e":4,"ch":"sms","st":"Nurturing","ag":"nurture","mins":146,"l":[["ai","Hi! Just checking in. Are you still thinking about your project this spring?"]]},
    {"e":5,"ch":"meta","st":"Proposal sent","ag":"sequence","mins":193,"l":[["ai","Hi! Just making sure you received your proposal. Any questions I can answer?"],["in","Got it, reviewing with my wife this weekend."]]},
    {"e":21,"ch":"sms","st":"Qualifying","ag":"lead_responder","mins":260,"l":[["in","Hi, do you do garage conversions? Thinking of turning ours into a home office."],["ai","We do! Garage conversions are one of our most popular projects. Is the garage attached to the house, and roughly how big is it?"],["in","Attached, 2 car, about 400 sq ft"],["ai","Perfect, thanks. Do you have a budget range in mind? It helps us suggest the right options."]]},
    {"e":22,"ch":"email","st":"Proposal sent","ag":"sequence","mins":355,"l":[["ai","Hi {first}! Your proposal for the bathroom remodel is attached. It includes demo, new tile, a walk-in shower and a double vanity."],["in","Thanks! Can we swap the tub for a larger shower? What would that do to the price?"],["ai","Great question. Swapping the tub for a larger walk-in shower usually adds $1,800 to $2,400. I've asked our estimator to send a revised price today."]]},
    {"e":23,"ch":"whatsapp","st":"Site walk booked","ag":"scheduler","mins":450,"l":[["in","Can someone come look at the deck this week?"],["ai","Absolutely. We have openings Wednesday at 2:00 PM or Friday at 9:00 AM for a site walk. Which works better?"],["in","Friday 9 works"],["ai","You're booked for Friday at 9:00 AM. Sam, our estimator, will text when he's on the way."]]},
    {"e":24,"ch":"sms","st":"Needs you","ag":"lead_responder","nh":true,"mins":545,"l":[["in","My contractor walked off the job halfway through a kitchen remodel. Can you take over an unfinished project?"],["ai","I'm sorry to hear that. We do take over unfinished projects. I'm getting the owner to call you personally today."]]},
    {"e":25,"ch":"google","st":"New lead","ag":"lead_responder","mins":640,"l":[["in","Looking for a quote on a second-story addition. 3 bed 2 bath home in Daly City."],["ai","Thanks for reaching out to {co}! Second-story additions are a specialty of ours. Have you already had plans drawn up, or would you need design help too?"]]},
    {"e":26,"ch":"meta","st":"Nurturing","ag":"nurture","mins":735,"l":[["in","Just browsing for now, maybe next year."],["ai","No problem at all! I'll send a few photos of recent projects now and then. Reply any time when you're ready to talk."],["ai","Here's a kitchen we just finished in Noe Valley. Thought you might like the layout!"]]},
    {"e":27,"ch":"email","st":"Project in progress","ag":"site_ops","mins":830,"l":[["ai","Today's update: drywall is hung in the kitchen and the electrician finished the rough-in. Taping starts tomorrow. 12 photos attached."],["in","Looks great! Can we add two more outlets on the island?"],["human","Yes, we can. I'll add it as a small change order, about $380. I'll send it over for you to sign."]]},
    {"e":28,"ch":"sms","st":"Payment reminder","ag":"payments","mins":925,"l":[["ai","Hi {first}! A friendly reminder that Stage 2 is due Friday. You can pay securely here any time."],["in","Paid it this morning, thanks!"],["ai","Got it, thank you! A receipt is on its way to your email."]]},
    {"e":29,"ch":"web","st":"Qualifying","ag":"lead_responder","mins":1020,"l":[["in","Website form: Need a price for replacing 14 windows, single-family home."],["ai","Thanks for your inquiry! Are the windows standard sizes, and are you after vinyl, wood or fiberglass frames?"]]},
    {"e":30,"ch":"sms","st":"Review requested","ag":"reputation","mins":1115,"l":[["ai","Hi {first}! Thanks again for choosing {co}. If you were happy with your project, would you mind leaving us a quick Google review?"],["in","Of course! You guys were amazing. Done."],["ai","Thank you so much, that really helps a small business like ours!"]]},
    {"e":31,"ch":"whatsapp","st":"Negotiation","ag":"sequence","mins":1210,"l":[["in","We got another proposal that's about 8% lower. Any wiggle room?"],["ai","Thanks for letting us know. Let me check with the team on what we can do and get back to you shortly."]]},
    {"e":32,"ch":"sms","st":"Missed call","ag":"lead_responder","mins":1305,"l":[["ai","Sorry we missed your call! This is {co}. How can we help today?"],["in","Need someone to look at water damage under the kitchen sink, it's spreading into the floor"],["ai","That sounds urgent. I can get someone out tomorrow morning for a site walk. Does 8:00 AM work?"]]}
  ]$j$;
  for r in select * from jsonb_array_elements(convos) loop
    k := (r->>'e')::int;
    first_nm := split_part(e_names[k], ' ', 1);
    last_at := now() - make_interval(mins => (r->>'mins')::int);
    human := exists (select 1 from jsonb_array_elements(r->'l') l where l->>0 = 'human');
    cnt := jsonb_array_length(r->'l');
    body := r->'l'->(cnt - 1)->>1;
    insert into threads (workspace_id, contact_id, enquiry_id, channel, status_label, assigned_agent_id, unread_count, needs_human, last_message_at, last_message_preview, ai_enabled, takeover_by_user_id)
    values (ws, e_contacts[k], e_ids[k], (r->>'ch')::channel_type, r->>'st', (select id from agents where workspace_id = ws and key = (r->>'ag')::agent_key),
            case when r->'l'->(cnt - 1)->>0 = 'in' then 1 else 0 end, coalesce((r->>'nh')::boolean, false), last_at,
            left(replace(replace(body, '{first}', first_nm), '{co}', co), 120), not human, case when human then owner end) returning id into tid;
    for j in 0..cnt - 1 loop
      who := r->'l'->j->>0;
      body := replace(replace(r->'l'->j->>1, '{first}', first_nm), '{co}', co);
      at := last_at - make_interval(mins => (cnt - 1 - j) * 5);
      insert into messages (workspace_id, thread_id, contact_id, direction, channel, status, body, sent_by_agent_id, sent_by_user_id, sent_at, created_at)
      values (ws, tid, e_contacts[k], case when who = 'in' then 'inbound' else 'outbound' end::message_direction, (r->>'ch')::channel_type,
              case when who = 'in' then 'delivered' else 'sent' end::message_status, body,
              case when who = 'ai' then (select id from agents where workspace_id = ws and key = (r->>'ag')::agent_key) end,
              case when who = 'human' then owner end, at, at);
    end loop;
  end loop;

  -- Agent status cards
  update agents a set status = v.st::agent_status, current_task = v.task, progress_pct = v.pct
  from (values
    ('lead_responder', 'working', 'Asking ' || e_names[1] || ' for photos of the back of the house', 40),
    ('nurture', 'working', 'Nurturing ' || e_names[4] || ' · day 3 of 21', 15),
    ('sequence', 'working', 'Queued day-5 message for ' || e_names[5], 50),
    ('scheduler', 'working', 'Booking a site walk for ' || e_names[3] || ' · Thu 10:00', 70),
    ('payments', 'needs_you', 'Chasing Mark & Jo Sutton · day 7 reminder', 85),
    ('site_ops', 'working', 'Writing today''s update for The Fishers · 14 photos', 60),
    ('supplier', 'working', 'Reading a new quote from Brookfield Timber', 30),
    ('reputation', 'idle', 'Asking ' || e_names[6] || ' for a Google review', 0)
  ) as v(key, st, task, pct) where a.workspace_id = ws and a.key = v.key::agent_key;

  -- Proposals
  for i in 0..5 loop
    total := pg_temp.ri(15, 90) * 100000;
    st := case when i < 3 then 'in_review' else pg_temp.pick(array['sent','viewed','accepted']) end;
    insert into quotes (workspace_id, number, contact_id, enquiry_id, status, subtotal_cents, total_cents, cost_cents, margin_pct, line_items, prepared_by_user_id, sent_at, viewed_at, decided_at, accepted_name, valid_until, created_at)
    values (ws, 'P-' || q_no, e_contacts[11 + i], e_ids[11 + i], st::quote_status, total, total, round(total * 0.88), 12,
            jsonb_build_array(
              jsonb_build_object('description', 'Labor', 'qty', 1, 'unit', 'lot', 'unit_price_cents', round(total * 0.55), 'total_cents', round(total * 0.55)),
              jsonb_build_object('description', 'Materials', 'qty', 1, 'unit', 'lot', 'unit_price_cents', round(total * 0.38), 'total_cents', round(total * 0.38)),
              jsonb_build_object('description', 'Permits and disposal', 'qty', 1, 'unit', 'lot', 'unit_price_cents', total - round(total * 0.55) - round(total * 0.38), 'total_cents', total - round(total * 0.55) - round(total * 0.38))),
            reviewer, case when st <> 'in_review' then pg_temp.ago(pg_temp.ri(1, 9)) end,
            case when st in ('viewed', 'accepted') then pg_temp.ago(1) end, case when st = 'accepted' then pg_temp.ago(0, 9) end,
            case when st = 'accepted' then e_names[11 + i] end, pg_temp.ld(30), pg_temp.ago(pg_temp.ri(0, 3)));
    q_no := q_no + 1;
  end loop;

  -- Invoices for projects in progress
  for i in 1..6 loop
    if i = 1 then
      insert into invoices (workspace_id, number, contact_id, job_id, stage_label, status, amount_cents, paid_cents, issued_on, due_on, paid_at, reminder_count)
      values (ws, 'INV-' || inv_no, wip_contacts[1], wip_jobs[1], 'Stage 3', 'overdue', 1420000, 0, pg_temp.ld(-21), pg_temp.ld(-7), null, 2) returning id into sutton_inv;
      inv_no := inv_no + 1;
      insert into invoices (workspace_id, number, contact_id, job_id, stage_label, status, amount_cents, paid_cents, issued_on, due_on, paid_at, reminder_count)
      values (ws, 'INV-' || inv_no, wip_contacts[1], wip_jobs[1], 'Stage 2', 'paid', 1860000, 1860000, pg_temp.ld(-54), pg_temp.ld(-40), pg_temp.ago(40), 0) returning id into iid;
      insert into payments (workspace_id, invoice_id, amount_cents, method, received_at) values (ws, iid, 1860000, 'ach', pg_temp.ago(40));
    else
      k := (i - 2) % 3;
      amt := round((wip->(i - 1)->>2)::bigint * 0.3);
      due := case when k = 0 then -pg_temp.ri(3, 20) when k = 1 then pg_temp.ri(2, 14) else -pg_temp.ri(2, 14) end;
      insert into invoices (workspace_id, number, contact_id, job_id, stage_label, status, amount_cents, paid_cents, issued_on, due_on, paid_at, reminder_count)
      values (ws, 'INV-' || inv_no, wip_contacts[i], wip_jobs[i], 'Stage 1', (case k when 0 then 'overdue' when 1 then 'sent' else 'paid' end)::invoice_status, amt,
              case when k = 2 then amt else 0 end, pg_temp.ld(due - 14), pg_temp.ld(due), case when k = 2 then pg_temp.ago(greatest(1, -due)) end, case when k = 0 then 2 else 0 end) returning id into iid;
      if k = 2 then insert into payments (workspace_id, invoice_id, amount_cents, method, received_at) values (ws, iid, amt, 'ach', pg_temp.ago(greatest(1, -due))); end if;
    end if;
    inv_no := inv_no + 1;
  end loop;

  -- Invoice history for completed projects
  i := 0;
  for r in select to_jsonb(t) from (select id, contact_id, contract_value_cents, completed_at from jobs where workspace_id = ws and status = 'completed' order by completed_at desc limit 18) t loop
    amt := round((r->>'contract_value_cents')::bigint * 0.25);
    d := least((r->>'completed_at')::timestamptz, now() - interval '3 days');
    st := case when i = 2 then 'partially_paid' when i = 5 then 'sent' else 'paid' end;
    paid := case st when 'paid' then amt when 'partially_paid' then round(amt / 2.0) else 0 end;
    insert into invoices (workspace_id, number, contact_id, job_id, stage_label, status, amount_cents, paid_cents, issued_on, due_on, paid_at, receipt_sent_at)
    values (ws, 'INV-' || inv_no, (r->>'contact_id')::uuid, (r->>'id')::uuid, 'Final payment', st::invoice_status, amt, paid, (d - interval '14 days')::date,
            case when st = 'paid' then d::date else pg_temp.ld(10 + i) end, case when st = 'paid' then d end, case when st = 'paid' then d end) returning id into iid;
    if paid > 0 then
      insert into payments (workspace_id, invoice_id, amount_cents, method, received_at) values (ws, iid, paid, pg_temp.pick(array['ach','card','check']), case when st = 'paid' then d else pg_temp.ago(4) end);
    end if;
    if i < 10 then
      insert into reviews (workspace_id, contact_id, job_id, source, author_name, rating, body, reply_draft, replied_at, created_at)
      select ws, (r->>'contact_id')::uuid, (r->>'id')::uuid, 'google', pg_temp.pick(first_names) || ' ' || left(pg_temp.pick(last_names), 1) || '.', v.rating, v.body, v.reply,
             case when v.reply is not null and i <> 6 then pg_temp.ago(i * 4 + 1) end, pg_temp.ago(i * 4 + 2)
      from (values
        (0, 5, 'Summit Ridge built our ADU and the whole thing was smooth from start to finish. Daily photo updates were a nice touch.', null),
        (1, 5, 'On time, on budget, and the crew cleaned up every single day. Would hire again.', null),
        (2, 5, 'Our kitchen looks incredible. Communication was fast, even on weekends.', null),
        (3, 4, 'Great work on the bathroom. One delay on tile delivery, but they kept us in the loop.', 'Thanks for the kind words! Sorry again about the tile delay, and enjoy the new bathroom.'),
        (4, 5, 'They took over a project another contractor abandoned and fixed everything. Lifesavers.', null),
        (5, 5, 'Professional from the first call. The estimate was detailed and the final price matched it.', null),
        (6, 3, 'Good quality, but scheduling the final walkthrough took longer than I hoped.', 'Thanks for the honest feedback. We''ve added more walkthrough slots so this doesn''t happen again.'),
        (7, 5, 'Second-story addition came out beautifully. Permits, inspections, all handled.', null),
        (8, 5, 'Fast responses, fair pricing, and a crew that respects your home.', null),
        (9, 4, 'Very happy with our deck. Would recommend.', null)
      ) as v(n, rating, body, reply) where v.n = i;
    end if;
    inv_no := inv_no + 1; i := i + 1;
  end loop;

  -- Subcontractors, suppliers, supplier quotes
  for i in 1..4 loop
    insert into subcontractors (workspace_id, company_name, trade, contact_name, phone, coi_carrier, coi_policy_number, coi_expires_on, license_expires_on, w9_on_file, rating)
    values (ws, sub_names[i], sub_trades[i], pg_temp.pick(first_names) || ' ' || pg_temp.pick(last_names), '+1415555' || right((2900 + pg_temp.ri(1, 99))::text, 4),
            'Hartford', 'GL-' || pg_temp.ri(100000, 999999), pg_temp.ld(sub_days[i]), pg_temp.ld(sub_days[i] + 200), true, 4.5);
  end loop;
  for i in 1..3 loop
    insert into suppliers (workspace_id, name, contact_name, email, categories)
    values (ws, suppliers[i], pg_temp.pick(first_names) || ' ' || pg_temp.pick(last_names), 'quotes@' || regexp_replace(lower(suppliers[i]), '[^a-z]+', '', 'g') || '.example.com', array['materials'])
    returning id into sid;
    budget := pg_temp.ri(30, 90) * 100000;
    k := case when i = 1 then 6 else pg_temp.ri(-3, 3) end;
    insert into supplier_quotes (workspace_id, supplier_id, job_id, budget_cents, total_cents, variance_pct, flagged, parsed_by_agent_id, items, received_at)
    values (ws, sid, wip_jobs[1], budget, round(budget * (1 + k / 100.0)), k, k > 5, (select id from agents where workspace_id = ws and key = 'supplier'),
            jsonb_build_array(jsonb_build_object('description', 'Framing lumber package', 'qty', 1, 'unit', 'lot', 'unit_price_cents', budget)), pg_temp.ago(i - 1, 8));
  end loop;

  -- Approvals waiting for the owner
  body := 'Hi Mark, a quick note from ' || co || ': Stage 3 is now 7 days overdue, so a 2% late fee has been added per the contract. Reply here if you have any questions.';
  insert into approvals (workspace_id, kind, title, summary, requested_by_agent_id, rule_key, contact_id, invoice_id, job_id, action_payload, draft_body, expires_at, created_at)
  values (ws, 'late_fee', 'Add a 2% late fee for Mark & Jo Sutton?', 'Stage 3 (USD 14,200) is 7 days overdue. Your contract allows it.',
          (select id from agents where workspace_id = ws and key = 'payments'), 'ask_discount_late_fee', wip_contacts[1], sutton_inv, wip_jobs[1],
          jsonb_build_object('action', jsonb_build_object('type', 'apply_late_fee', 'invoiceId', sutton_inv, 'feePct', 2),
                             'follow_up_message', jsonb_build_object('channel', 'sms', 'contactId', wip_contacts[1], 'body', body)),
          body, now() + interval '7 days', now() - interval '25 minutes');
  insert into quotes (workspace_id, number, contact_id, enquiry_id, status, subtotal_cents, total_cents, cost_cents, margin_pct, line_items, prepared_by_user_id, sent_at, created_at)
  values (ws, 'P-' || q_no, e_contacts[5], e_ids[5], 'sent', 4200000, 4200000, 3780000, 10,
          '[{"description":"Labor","qty":1,"unit":"lot","unit_price_cents":2310000,"total_cents":2310000},{"description":"Materials","qty":1,"unit":"lot","unit_price_cents":1596000,"total_cents":1596000},{"description":"Permits and disposal","qty":1,"unit":"lot","unit_price_cents":294000,"total_cents":294000}]',
          reviewer, pg_temp.ago(5), pg_temp.ago(6)) returning id into disc_q;
  body := 'Good news ' || split_part(e_names[5], ' ', 1) || ', we can take 5% off if you''d like to go ahead this month.';
  insert into approvals (workspace_id, kind, title, summary, requested_by_agent_id, rule_key, contact_id, enquiry_id, quote_id, action_payload, draft_body, expires_at, created_at)
  values (ws, 'discount', 'Offer ' || e_names[5] || ' a 5% saving?', 'They have a cheaper proposal. Your margin would go from 10% to 5%.',
          (select id from agents where workspace_id = ws and key = 'sequence'), 'ask_discount_late_fee', e_contacts[5], e_ids[5], disc_q,
          jsonb_build_object('action', jsonb_build_object('type', 'apply_discount', 'quoteId', disc_q, 'discountPct', 5),
                             'follow_up_message', jsonb_build_object('channel', 'sms', 'contactId', e_contacts[5], 'body', body)),
          body, now() + interval '7 days', now() - interval '70 minutes');
  insert into appointments (workspace_id, contact_id, job_id, kind, title, starts_at, ends_at, assigned_field_member_id, booked_by_agent_id)
  values (ws, wip_contacts[3], wip_jobs[3], 'job_day', 'Riverside concrete pour', (pg_temp.ld(1)::text || ' 07:00')::timestamp at time zone tz,
          (pg_temp.ld(1)::text || ' 15:00')::timestamp at time zone tz, field_first, (select id from agents where workspace_id = ws and key = 'scheduler')) returning id into appt;
  monday := 1;
  while extract(isodow from pg_temp.ld(monday)) <> 1 loop monday := monday + 1; end loop;
  insert into approvals (workspace_id, kind, title, summary, requested_by_agent_id, rule_key, contact_id, job_id, action_payload, expires_at, created_at)
  values (ws, 'reschedule', 'Move the Riverside concrete pour to Monday?', 'Forecast shows 85% rain. Crew and client would be told once you approve.',
          (select id from agents where workspace_id = ws and key = 'scheduler'), 'weather', wip_contacts[3], wip_jobs[3],
          jsonb_build_object('action', jsonb_build_object('type', 'reschedule_appointment', 'appointmentId', appt,
                               'newStartsAt', to_char(((pg_temp.ld(monday)::text || ' 07:00')::timestamp at time zone tz) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS".000Z"'),
                               'reason', '85% rain forecast'), 'follow_up_message', null),
          now() + interval '7 days', now() - interval '3 hours');

  -- Site walks on the calendar
  i := 0;
  for r in select to_jsonb(t) from (select e.id, e.contact_id, c.full_name from enquiries e join contacts c on c.id = e.contact_id
                                    where e.workspace_id = ws and e.stage_id = (select id from pipeline_stages where workspace_id = ws and key = 'site_visit_booked')
                                    order by e.created_at desc limit 8) t loop
    at := (pg_temp.ld(1 + i / 2)::text || case when i % 2 = 1 then ' 14:00' else ' 09:00' end)::timestamp at time zone tz;
    insert into appointments (workspace_id, contact_id, enquiry_id, kind, title, starts_at, ends_at, assigned_user_id, booked_by_agent_id)
    values (ws, (r->>'contact_id')::uuid, (r->>'id')::uuid, 'site_visit', 'Site walk · ' || (r->>'full_name'), at, at + interval '1 hour', estimator,
            (select id from agents where workspace_id = ws and key = 'scheduler'));
    i := i + 1;
  end loop;

  -- Supervisor decisions + activity feed
  insert into supervisor_decisions (workspace_id, agent_id, kind, title, detail, created_at)
  select ws, (select id from agents where workspace_id = ws and key = v.ag::agent_key), v.kind, v.title, v.detail, now() - make_interval(mins => v.mins)
  from (values
    ('routed', 'Gave the Lead Responder a new Meta lead', e_names[7] || ' · Bathroom remodels', 'lead_responder', 4),
    ('flagged', 'Supplier Agent read a new quote', 'Brookfield Timber · prices up 6%', 'supplier', 18),
    ('flagged', 'Site Ops flagged expiring insurance', 'Golden Gate Electric · COI expires in 20 days', 'site_ops', 55),
    ('stopped_sequence', 'Stopped a sequence early', e_names[8] || ' replied and booked a call', 'sequence', 120),
    ('routed', 'Lead Responder qualified ' || e_names[1], 'Kitchen remodels · in service area', 'lead_responder', 160),
    ('fixed', 'Retried a failed WhatsApp send', 'Delivered on the second attempt', 'lead_responder', 240),
    ('handed_off', 'Handed ' || e_names[9] || ' to Jordan', 'Asked for a firm price', 'lead_responder', 300),
    ('approval_created', 'Asked for your OK on a late fee', 'Mark & Jo Sutton', 'payments', 25)
  ) as v(kind, title, detail, ag, mins);
  insert into activity_logs (workspace_id, actor_type, actor_agent_id, actor_user_id, action, summary, created_at)
  select ws, v.actor::actor_type, (select id from agents where workspace_id = ws and key = v.ag::agent_key), case when v.actor = 'user' then reviewer end, v.action, v.summary,
         now() - make_interval(mins => v.mins)
  from (values
    ('system', 'call.text_back', 'lead_responder', 'Missed call texted back', 9),
    ('agent', 'invoice.reminder_sent', 'payments', 'Payments Agent sent a reminder · Mark & Jo Sutton', 32),
    ('agent', 'appointment.booked', 'scheduler', 'Site walk booked by AI · ' || e_names[3], 75),
    ('system', 'invoice.paid', null, 'Stage 2 invoice paid · Mark & Jo Sutton', 140),
    ('user', 'quote.submitted', null, 'Priya Nair submitted P-2030 for review', 200)
  ) as v(actor, action, ag, summary, mins);
  for k in 0..44 loop
    select v.actor, v.action, v.ag, v.summary into who, st, stg, body from (values
      (0, 'agent', 'lead.qualified', 'lead_responder', 'Lead Responder qualified ' || e_names[12] || ' · in service area'),
      (1, 'agent', 'appointment.booked', 'scheduler', 'Site walk booked by AI · ' || e_names[13]),
      (2, 'agent', 'quote.follow_up', 'sequence', 'Proposal follow-up sent · ' || e_names[14]),
      (3, 'agent', 'invoice.reminder_sent', 'payments', 'Payment reminder sent · Elena Ramirez'),
      (4, 'system', 'invoice.paid', null, 'Invoice paid by card · Grace Hughes'),
      (5, 'agent', 'job.update_sent', 'site_ops', 'Daily update sent with 9 photos · Marcus Johnson'),
      (6, 'agent', 'review.requested', 'reputation', 'Asked ' || e_names[15] || ' for a Google review'),
      (7, 'system', 'review.added', null, 'New 5-star Google review'),
      (8, 'agent', 'supplier_quote.parsed', 'supplier', 'Read a quote from Bay Area Lumber Co. · within budget'),
      (9, 'user', 'quote.approved', null, 'Jordan approved a proposal for ' || e_names[16]),
      (10, 'system', 'call.text_back', 'lead_responder', 'Missed call texted back in 6 seconds'),
      (11, 'agent', 'lead.nurture_step', 'nurture', 'Nurture message sent · ' || e_names[17] || ' · day 7 of 21'),
      (12, 'supervisor', 'supervisor.routed', null, 'Supervisor routed a new Google lead to the Lead Responder'),
      (13, 'agent', 'appointment.reminder_sent', 'scheduler', 'Reminder sent for tomorrow''s site walk · ' || e_names[18]),
      (14, 'user', 'job.completed', null, 'Carlos Mendez marked a project complete')
    ) as v(n, actor, action, ag, summary) where v.n = k % 15;
    insert into activity_logs (workspace_id, actor_type, actor_agent_id, actor_user_id, action, summary, created_at)
    values (ws, who::actor_type, (select id from agents where workspace_id = ws and key = stg::agent_key), case when who = 'user' then owner end, st, body,
            now() - make_interval(mins => 240 + k * 215 + pg_temp.ri(0, 90)));
  end loop;

  -- Tasks, announcements, notifications
  insert into tasks (workspace_id, title, priority, due_at, assigned_user_id, created_by_agent_id)
  select ws, v.title, v.pr, now() + make_interval(days => v.dd), owner, (select id from agents where workspace_id = ws and key = v.ag::agent_key)
  from (values
    ('Call ' || e_names[9] || ' about pricing', 'high', -1, 'lead_responder'),
    ('Renew COI reminder for Golden Gate Electric', 'normal', 5, 'site_ops'),
    ('Review P-2030', 'high', 0, 'sequence'),
    ('Order tile samples', 'normal', 2, null),
    ('Confirm dumpster swap', 'low', 1, null),
    ('Follow up on Mark & Jo Sutton overdue invoice', 'urgent', -2, 'payments')
  ) as v(title, pr, dd, ag);
  insert into announcements (workspace_id, title, body, audience, author_user_id) values
    (ws, 'Holiday schedule', 'Office closed Dec 24–26. Crews: site photos still due daily.', 'all', owner),
    (ws, 'New safety checklist', 'Use the new ladder checklist on every site from Monday.', 'field', owner);
  insert into notifications (workspace_id, user_id, title, body, link) values
    (ws, null, '3 things need your OK', 'Late fee, discount and a weather reschedule.', '/supervisor'),
    (ws, owner, 'P-2030 is ready for review', null, '/quote-review');

  -- Workflow runs this month (~2,190 at ~98.6% success)
  update workflows set created_by_user_id = owner where workspace_id = ws;
  insert into workflow_runs (workspace_id, automation_id, agent_id, status, trigger_event, started_at, finished_at, needed_human, pipeline_value_cents, workflow_id)
  select ws, a.id, a.agent_id, case when g % 71 = 0 then 'failed'::run_status else 'succeeded'::run_status end, 'seed', t.ts, t.ts + interval '40 seconds',
         (g % 37 = 0), case when g % 5 = 0 then (g % 9 + 1) * 250000 end, a.workflow_id
  from generate_series(1, 2190) g
  join (select id, agent_id, workflow_id, row_number() over (order by position) - 1 as rn, count(*) over () as cnt from automations where workspace_id = ws and enabled) a on a.rn = g % a.cnt
  cross join lateral (select date_trunc('month', now()) + (random() * (now() - date_trunc('month', now()))) + (g * interval '0') as ts) t;

  raise notice 'Demo workspace % created', ws;
end $demo$;
