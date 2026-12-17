CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users (TOURIST | AUTHORITY | ADMIN)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT,
    role TEXT NOT NULL CHECK (role IN ('TOURIST', 'AUTHORITY', 'ADMIN')),
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. City Configuration (City-agnostic setup)
CREATE TABLE IF NOT EXISTS city_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_name TEXT UNIQUE NOT NULL,
    center_lat DOUBLE PRECISION NOT NULL,
    center_lon DOUBLE PRECISION NOT NULL,
    bbox_south DOUBLE PRECISION NOT NULL,
    bbox_west DOUBLE PRECISION NOT NULL,
    bbox_north DOUBLE PRECISION NOT NULL,
    bbox_east DOUBLE PRECISION NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Digital Tourist IDs (Zero-PII on-chain, AES-256 encrypted off-chain + DPDP TTL)
CREATE TABLE IF NOT EXISTS digital_tourist_ids (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    dtid_code TEXT UNIQUE NOT NULL,
    encrypted_kyc_blob TEXT NOT NULL,
    encrypted_emergency_contacts TEXT NOT NULL,
    device_hmac_key TEXT NOT NULL,
    permit_type TEXT NOT NULL DEFAULT 'NONE' CHECK (permit_type IN ('NONE', 'ILP', 'PAP', 'RAP')),
    identity_hash TEXT NOT NULL,
    chain_tx_hash TEXT,
    valid_from TIMESTAMPTZ NOT NULL,
    valid_until TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED', 'EXPIRED', 'PURGED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Trips & Itineraries
CREATE TABLE IF NOT EXISTS trips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    city_name TEXT NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    budget_tier TEXT NOT NULL DEFAULT 'MEDIUM',
    preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS itinerary_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    day_number INT NOT NULL,
    order_index INT NOT NULL,
    poi_name TEXT NOT NULL,
    category TEXT NOT NULL,
    location GEOMETRY(Point, 4326) NOT NULL,
    planned_start TIMESTAMPTZ,
    planned_end TIMESTAMPTZ,
    safety_tier TEXT NOT NULL DEFAULT 'SAFE',
    notes TEXT
);

CREATE TABLE IF NOT EXISTS trip_routes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    day_number INT NOT NULL,
    route_geom GEOMETRY(LineString, 4326) NOT NULL,
    distance_m DOUBLE PRECISION NOT NULL DEFAULT 0,
    duration_s DOUBLE PRECISION NOT NULL DEFAULT 0
);

-- 5. Geo-Fences (Safe=0.0, Caution=0.5, Restricted=1.0)
CREATE TABLE IF NOT EXISTS geo_fences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_name TEXT NOT NULL,
    name TEXT NOT NULL,
    zone_type TEXT NOT NULL CHECK (zone_type IN ('SAFE', 'CAUTION', 'RESTRICTED')),
    risk_weight DOUBLE PRECISION NOT NULL CHECK (risk_weight IN (0.0, 0.5, 1.0)),
    boundary GEOMETRY(Polygon, 4326) NOT NULL,
    active_hours JSONB NOT NULL DEFAULT '{"always": true}'::jsonb,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Telemetry Logs (Ephemeral TTL under DPDP Act)
CREATE TABLE IF NOT EXISTS telemetry_logs (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trip_id UUID REFERENCES trips(id) ON DELETE SET NULL,
    location GEOMETRY(Point, 4326) NOT NULL,
    speed_mps DOUBLE PRECISION NOT NULL DEFAULT 0,
    heading_deg DOUBLE PRECISION NOT NULL DEFAULT 0,
    battery_pct INT,
    risk_r DOUBLE PRECISION NOT NULL DEFAULT 0,
    safety_score INT NOT NULL DEFAULT 100,
    escalation_tier TEXT NOT NULL DEFAULT 'NORMAL',
    risk_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
    anomaly_flag BOOLEAN NOT NULL DEFAULT FALSE,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Emergency Units
CREATE TABLE IF NOT EXISTS emergency_units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_name TEXT NOT NULL,
    unit_name TEXT NOT NULL,
    unit_type TEXT NOT NULL CHECK (unit_type IN ('POLICE', 'MEDICAL', 'TOURISM_PATROL')),
    location GEOMETRY(Point, 4326) NOT NULL,
    is_available BOOLEAN NOT NULL DEFAULT TRUE
);

-- 8. Merkle Batches (64-leaf SOS batch anchoring)
CREATE TABLE IF NOT EXISTS merkle_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_code TEXT UNIQUE NOT NULL,
    merkle_root TEXT NOT NULL,
    leaf_count INT NOT NULL,
    chain_tx_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. SOS Incidents
CREATE TABLE IF NOT EXISTS incidents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    dtid_id UUID REFERENCES digital_tourist_ids(id) ON DELETE SET NULL,
    trip_id UUID REFERENCES trips(id) ON DELETE SET NULL,
    assigned_unit_id UUID REFERENCES emergency_units(id) ON DELETE SET NULL,
    merkle_batch_id UUID REFERENCES merkle_batches(id) ON DELETE SET NULL,
    trigger_type TEXT NOT NULL CHECK (trigger_type IN ('MANUAL_SOS', 'VOICE_SOS', 'AUTO_ANOMALY', 'SMS_FALLBACK')),
    severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'DISPATCHED', 'RESOLVED')),
    location GEOMETRY(Point, 4326) NOT NULL,
    snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    incident_hash TEXT NOT NULL,
    chain_tx_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

-- Spatial & Lookup Indexes
CREATE INDEX IF NOT EXISTS idx_geofences_boundary ON geo_fences USING GIST (boundary);
CREATE INDEX IF NOT EXISTS idx_geofences_city ON geo_fences (city_name, is_active);
CREATE INDEX IF NOT EXISTS idx_trip_routes_geom ON trip_routes USING GIST (route_geom);
CREATE INDEX IF NOT EXISTS idx_telemetry_user_time ON telemetry_logs (user_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents (status, created_at DESC);

-- Seed Default Pilot City (Shillong - easily changeable via /api/v1/cities/configure)
INSERT INTO city_configs (city_name, center_lat, center_lon, bbox_south, bbox_west, bbox_north, bbox_east, is_active)
VALUES ('Shillong', 25.5788, 91.8933, 25.52, 91.82, 25.63, 91.96, TRUE)
ON CONFLICT (city_name) DO NOTHING;

-- Seed Sample Geo-Fences (Safe, Caution, Restricted) for Shillong
INSERT INTO geo_fences (city_name, name, zone_type, risk_weight, boundary, description)
SELECT 'Shillong', 'Police Bazaar Tourist Core', 'SAFE', 0.0,
       ST_GeomFromText('POLYGON((91.875 25.572, 91.888 25.572, 91.888 25.584, 91.875 25.584, 91.875 25.572))', 4326),
       'Patrolled urban tourist hub with active CCTV and helpdesks'
WHERE NOT EXISTS (SELECT 1 FROM geo_fences WHERE name = 'Police Bazaar Tourist Core');

INSERT INTO geo_fences (city_name, name, zone_type, risk_weight, boundary, description)
SELECT 'Shillong', 'Laitkor Ridge Steep Slope Corridor', 'CAUTION', 0.5,
       ST_GeomFromText('POLYGON((91.890 25.545, 91.915 25.545, 91.915 25.562, 91.890 25.562, 91.890 25.545))', 4326),
       'Steep terrain and fog/landslide caution corridor after dusk'
WHERE NOT EXISTS (SELECT 1 FROM geo_fences WHERE name = 'Laitkor Ridge Steep Slope Corridor');

INSERT INTO geo_fences (city_name, name, zone_type, risk_weight, boundary, description)
SELECT 'Shillong', 'Upper Forest Protected Buffer', 'RESTRICTED', 1.0,
       ST_GeomFromText('POLYGON((91.835 25.535, 91.855 25.535, 91.855 25.552, 91.835 25.552, 91.835 25.535))', 4326),
       'Restricted forest buffer without permit and low cellular coverage'
WHERE NOT EXISTS (SELECT 1 FROM geo_fences WHERE name = 'Upper Forest Protected Buffer');

-- Seed Sample Emergency Units
INSERT INTO emergency_units (city_name, unit_name, unit_type, location)
SELECT 'Shillong', 'Sadar Tourist Police Unit 1', 'POLICE',
       ST_SetSRID(ST_MakePoint(91.8818, 25.5760), 4326)
WHERE NOT EXISTS (SELECT 1 FROM emergency_units WHERE unit_name = 'Sadar Tourist Police Unit 1');

INSERT INTO emergency_units (city_name, unit_name, unit_type, location)
SELECT 'Shillong', 'Civil Hospital Emergency Dispatch', 'MEDICAL',
       ST_SetSRID(ST_MakePoint(91.8872, 25.5718), 4326)
WHERE NOT EXISTS (SELECT 1 FROM emergency_units WHERE unit_name = 'Civil Hospital Emergency Dispatch');
