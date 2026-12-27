"""Identidad provisional del equipo, hasta integrar el login."""


def obtener_admin_provisional() -> int:
    """Laura, usuario.id = 1, igual que ADMIN en frontend/src/zonas/usuarios.ts.

    Esta dependencia no autentica peticiones. Se sustituirá por la identidad
    verificada de Identity Platform cuando se implemente el login.
    """
    return 1
