import socket
import json
import unreal

def spawn_actor_from_manifest(data):
    try:
        manifest = json.loads(data)
        actor_class_path = manifest.get("asset_path", "/Engine/BasicShapes/Cube.Cube")
        location = manifest.get("location", {"x": 0, "y": 0, "z": 0})
        rotation = manifest.get("rotation", {"pitch": 0, "yaw": 0, "roll": 0})
        scale = manifest.get("scale", {"x": 1, "y": 1, "z": 1})

        loaded_asset = unreal.EditorAssetLibrary.load_asset(actor_class_path)
        if not loaded_asset:
            unreal.log_warning(f"[PrimordiaOS Bridge] Failed to load asset: {actor_class_path}")
            return

        spawn_location = unreal.Vector(location['x'], location['y'], location['z'])
        spawn_rotation = unreal.Rotator(rotation['pitch'], rotation['yaw'], rotation['roll'])
        spawn_scale = unreal.Vector(scale['x'], scale['y'], scale['z'])

        actor = unreal.EditorLevelLibrary.spawn_actor_from_class(
            unreal.StaticMeshActor, spawn_location, spawn_rotation
        )
        if actor:
            actor.static_mesh_component.set_static_mesh(loaded_asset)
            actor.set_actor_scale_3d(spawn_scale)
            actor.set_actor_label(manifest.get("label", "Primordia_SpawnedActor"))
            unreal.log(f"[PrimordiaOS Bridge] Spawned: {actor.get_name()} at {spawn_location}")

    except Exception as e:
        unreal.log_error(f"[PrimordiaOS Bridge Error]: {str(e)}")

def start_ue_socket_server(host='127.0.0.1', port=9999):
    server_socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server_socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server_socket.bind((host, port))
    server_socket.listen(5)
    unreal.log(f"[PrimordiaOS Bridge] Active on {host}:{port}. Awaiting Gemma manifests...")

    while True:
        client, addr = server_socket.accept()
        data = client.recv(4096).decode('utf-8')
        if data:
            spawn_actor_from_manifest(data)
        client.close()

start_ue_socket_server()
