-- Usuarios, roles y permisos del programa de plantillas (Ernesto, 2026-12-15). Se puede correr varias veces.

CREATE TABLE IF NOT EXISTS modulos (
  clave   text PRIMARY KEY,
  nombre  text NOT NULL,
  orden   int  NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS roles (
  id          serial PRIMARY KEY,
  clave       text UNIQUE NOT NULL,
  nombre      text UNIQUE NOT NULL,
  descripcion text NOT NULL DEFAULT '',
  sistema     boolean NOT NULL DEFAULT false,   -- los que trae el programa no se borran
  todo        boolean NOT NULL DEFAULT false    -- administrador: todos los permisos, no se pueden quitar
);

-- acción: ver, agregar, modificar, eliminar
CREATE TABLE IF NOT EXISTS rol_permisos (
  rol_id  int  NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  modulo  text NOT NULL REFERENCES modulos(clave) ON DELETE CASCADE,
  accion  text NOT NULL CHECK (accion IN ('ver', 'agregar', 'modificar', 'eliminar')),
  PRIMARY KEY (rol_id, modulo, accion)
);

CREATE TABLE IF NOT EXISTS usuarios (
  id             serial PRIMARY KEY,
  usuario        text NOT NULL,
  nombre         text NOT NULL DEFAULT '',
  clave_hash     text NOT NULL,                 -- bcrypt
  rol_id         int  NOT NULL REFERENCES roles(id),
  activo         boolean NOT NULL DEFAULT true, -- dado de baja = false (no puede entrar)
  debe_cambiar   boolean NOT NULL DEFAULT false,
  version_token  int  NOT NULL DEFAULT 1,       -- al cambiar clave, rol o dar de baja sube: las sesiones abiertas dejan de valer
  intentos       int  NOT NULL DEFAULT 0,
  bloqueado_hasta timestamptz,
  ultimo_ingreso timestamptz,
  creado         timestamptz NOT NULL DEFAULT now(),
  modificado     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS usuarios_usuario ON usuarios (lower(usuario));
-- carpeta en Diseños/ de cada cuenta con rol Diseñador (2026-12-19); la pone el servidor y no cambia con el nombre
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS carpeta text NOT NULL DEFAULT '';

-- excepciones por usuario: permitido = true lo da aunque su rol no lo tenga; false lo quita aunque su rol lo tenga
CREATE TABLE IF NOT EXISTS usuario_permisos (
  usuario_id int  NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  modulo     text NOT NULL REFERENCES modulos(clave) ON DELETE CASCADE,
  accion     text NOT NULL CHECK (accion IN ('ver', 'agregar', 'modificar', 'eliminar')),
  permitido  boolean NOT NULL,
  PRIMARY KEY (usuario_id, modulo, accion)
);

CREATE TABLE IF NOT EXISTS registro (
  id         bigserial PRIMARY KEY,
  fecha      timestamptz NOT NULL DEFAULT now(),
  usuario_id int REFERENCES usuarios(id) ON DELETE SET NULL,
  usuario    text NOT NULL DEFAULT '',          -- el nombre queda aunque el usuario se elimine
  accion     text NOT NULL,
  detalle    text NOT NULL DEFAULT '',
  ip         text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS registro_fecha ON registro (fecha DESC);

INSERT INTO modulos (clave, nombre, orden) VALUES
  ('pacientes',  'Pacientes y diseños', 1),
  ('biblioteca', 'Biblioteca',          2),
  ('maquinas',   'Máquinas',            3),
  ('fresado',    'Fresado',             4),
  ('impresion',  'Impresión',           5),
  ('reportes',   'Reportes',            6)
ON CONFLICT (clave) DO UPDATE SET nombre = EXCLUDED.nombre, orden = EXCLUDED.orden;

INSERT INTO roles (clave, nombre, descripcion, sistema, todo) VALUES
  ('administrador', 'Administrador', 'Puede hacer todo, y es el único que maneja usuarios, roles y permisos.', true, true),
  ('disenador',     'Diseñador',     'Diseña plantillas. Ve los diseños de todos; elimina solo los suyos.', true, false),
  ('produccion',    'Producción',    'Fresado, impresión y máquinas. Ve los diseños sin cambiarlos.', true, false),
  ('lectura',       'Solo lectura',  'Puede ver todo y no cambia nada.', true, false)
ON CONFLICT (clave) DO NOTHING;

-- permisos iniciales (solo si el rol todavía no tiene ninguno: lo que se cambie en la pantalla de permisos se respeta)
INSERT INTO rol_permisos (rol_id, modulo, accion)
SELECT r.id, p.modulo, p.accion FROM roles r
JOIN (VALUES
  ('disenador', 'pacientes', 'ver'), ('disenador', 'pacientes', 'agregar'), ('disenador', 'pacientes', 'modificar'), ('disenador', 'pacientes', 'eliminar'),
  ('disenador', 'biblioteca', 'ver'), ('disenador', 'biblioteca', 'agregar'),
  ('disenador', 'maquinas', 'ver'),
  ('disenador', 'fresado', 'ver'), ('disenador', 'fresado', 'agregar'),
  ('disenador', 'impresion', 'ver'), ('disenador', 'impresion', 'agregar'),
  ('disenador', 'reportes', 'ver'), ('disenador', 'reportes', 'agregar'),
  ('produccion', 'pacientes', 'ver'), ('produccion', 'biblioteca', 'ver'),
  ('produccion', 'maquinas', 'ver'), ('produccion', 'maquinas', 'modificar'),
  ('produccion', 'fresado', 'ver'), ('produccion', 'fresado', 'agregar'), ('produccion', 'fresado', 'modificar'),
  ('produccion', 'impresion', 'ver'), ('produccion', 'impresion', 'agregar'), ('produccion', 'impresion', 'modificar'),
  ('produccion', 'reportes', 'ver'), ('produccion', 'reportes', 'agregar'),
  ('lectura', 'pacientes', 'ver'), ('lectura', 'biblioteca', 'ver'), ('lectura', 'maquinas', 'ver'),
  ('lectura', 'fresado', 'ver'), ('lectura', 'impresion', 'ver'), ('lectura', 'reportes', 'ver')
) AS p(rol, modulo, accion) ON p.rol = r.clave
WHERE NOT EXISTS (SELECT 1 FROM rol_permisos x WHERE x.rol_id = r.id)
ON CONFLICT DO NOTHING;

-- impresora de cinta (2026-12-15): qué mandó cada usuario desde el programa, y mantenimiento (demo)
CREATE TABLE IF NOT EXISTS impresora_envios (
  id          serial PRIMARY KEY,
  cuando      timestamptz NOT NULL DEFAULT now(),
  usuario_id  integer,
  usuario     text NOT NULL DEFAULT '',
  archivo     text NOT NULL,
  pacientes   text NOT NULL DEFAULT '',
  disenos     text NOT NULL DEFAULT '',
  segundos    integer,
  gramos      real
);
CREATE TABLE IF NOT EXISTS impresora_mantenimiento (
  id            serial PRIMARY KEY,
  tarea         text NOT NULL,
  detalle       text NOT NULL DEFAULT '',
  cada_horas    integer NOT NULL,
  ultima_horas  real,
  ultima_fecha  timestamptz,
  usuario       text NOT NULL DEFAULT '',
  orden         integer NOT NULL DEFAULT 0
);
