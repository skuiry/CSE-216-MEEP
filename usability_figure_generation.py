
import pandas as pd
import matplotlib.pyplot as plt
import numpy as np

# Load usability study responses
df = pd.read_csv(
    "CSE 216 MEEP Usability Study (Responses) - Form Responses 1.csv"
)

# Extract the four evaluation criteria
responses = df.iloc[:, 1:5].copy()

labels = [
    "Ease of Use",
    "Understanding the Purpose",
    "Learning About Map Projections",
    "Willingness to Recommend"
]

responses.columns = labels
n = len(responses)

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 12,
    "axes.spines.top": False,
    "axes.spines.right": False
})

# ==========================================
# FIGURE 1: Average Usability Ratings
# ==========================================

means = responses.mean()

fig, ax = plt.subplots(figsize=(10, 5))

bars = ax.barh(
    labels,
    means,
    color="#397D68",
    height=0.55
)

# Display mean values on each bar
for bar, mean in zip(bars, means):
    ax.text(
        mean + 0.06,
        bar.get_y() + bar.get_height() / 2,
        f"{mean:.2f}",
        va="center",
        fontweight="bold"
    )

ax.set_xlim(0, 5.4)
ax.set_xticks(range(6))
ax.set_xlabel("Mean Rating (1–5)")
ax.set_title(
    f"Mean Usability Evaluation Ratings (N = {n})",
    fontweight="bold",
    pad=15
)

ax.invert_yaxis()
ax.set_axisbelow(True)
ax.grid(axis="x", alpha=0.2)

plt.tight_layout()
plt.savefig("figure1_mean_ratings.png", dpi=300, bbox_inches="tight")
plt.show()

# ==========================================
# FIGURE 2: Likert Response Distribution
# ==========================================

ratings = [1, 2, 3, 4, 5]

counts = pd.DataFrame({
    rating: (responses == rating).sum()
    for rating in ratings
})

percentages = counts / n * 100

colors = [
    "#C64D4D",  # Strongly disagree
    "#E6A16B",  # Disagree
    "#C5C5C5",  # Neutral
    "#91BBA6",  # Agree
    "#287B57"   # Strongly agree
]

legend_labels = [
    "1 – Strongly Disagree",
    "2 – Disagree",
    "3 – Neutral",
    "4 – Agree",
    "5 – Strongly Agree"
]

fig, ax = plt.subplots(figsize=(12, 5))

left = np.zeros(len(labels))

for rating, color, legend_label in zip(
    ratings, colors, legend_labels
):
    values = percentages[rating].values

    ax.barh(
        labels,
        values,
        left=left,
        color=color,
        label=legend_label,
        height=0.55,
        edgecolor="white",
        linewidth=1
    )

    # Display participant counts within each segment
    for i, value in enumerate(values):
        if value > 0:
            ax.text(
                left[i] + value / 2,
                i,
                str(counts.iloc[i][rating]),
                ha="center",
                va="center",
                color="white" if rating in [1, 5] else "black",
                fontweight="bold"
            )

    left += values

ax.set_xlim(0, 100)
ax.set_xticks(range(0, 101, 20))
ax.set_xticklabels([f"{i}%" for i in range(0, 101, 20)])
ax.set_xlabel("Percentage of Participants")

ax.set_title(
    f"Distribution of Usability Study Responses (N = {n})",
    fontweight="bold",
    pad=15
)

ax.invert_yaxis()

ax.legend(
    loc="upper center",
    bbox_to_anchor=(0.5, -0.18),
    ncol=3,
    frameon=False,
    fontsize=10
)

plt.tight_layout()
plt.savefig("figure2_response_distribution.png",
            dpi=300, bbox_inches="tight")
plt.show()

# Print summary statistics
print("\nUsability Study Summary:")
print(responses.mean().round(2))
print(f"\nOverall mean: {responses.to_numpy().mean():.2f}")
