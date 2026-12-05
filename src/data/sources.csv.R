library(dplyr)
library(tidyr)
library(readxl)
library(readr)
library(stringr)
library(googlesheets4)

# last updated: 2026-06-01

# Skip authentication for public/link-shareable sheets
gs4_deauth() # 2026-06-01

# Your Google Sheet ID (extracted from URL)
# sheet_id <- "1ijg_v1HWoYDeS-SKxJMWHlr7AdGiCs7z7f8FhNG7Naw" # 2026-11-10
sheet_id <- "10ZMGjh0TKSleCDj0eT8iC5T91fGksKsiE66k0Ub9INA" # v2 on main

# read data
sources <- read_sheet(
    sheet_id,
    # skip = 2,
    # col_types = "c" # Read everything as character first, then convert
) %>%
    # keep the keyword column if the sheet has one
    select(1:9, matches("^keywords?$", ignore.case = TRUE)) %>%
    rename(
        type = Type,
        title = document
    ) %>%
    # only entries with titles (for cards)
    drop_na(type)

# normalise the keyword column name; does nothing if there is none
kw <- grep("^keywords?$", names(sources), ignore.case = TRUE)
if (length(kw) == 1) names(sources)[kw] <- "keywords"

# write data
cat(format_csv(sources))
write_csv(sources, "sources.csv")
