
# Create virtual environment
python -m venv .venv

# Activate virtual environment
& .\.venv\Scripts\Activate.ps1

# Upgrade pip
python -m pip install --upgrade pip

# Install required libraries
python -m pip install matplotlib cartopy

# Verify installation
python -c "import re; from collections import OrderedDict; import matplotlib.pyplot; from matplotlib.patches import Rectangle; from matplotlib.widgets import Button, RadioButtons, TextBox; import cartopy.crs; import cartopy.feature; print('All libraries installed successfully!')"

Write-Host "Virtual environment is ready!"
