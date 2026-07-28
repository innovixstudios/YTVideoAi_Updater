# Empaqueta el controlador como .exe standalone (requiere Python + pip solo en la máquina de build).
pip install -r requirements.txt

pyinstaller --noconfirm --onefile --windowed `
    --name "VeoStudioControlador" `
    --add-data "config.json;." `
    main.py

Write-Host "Listo: dist\VeoStudioControlador.exe"
