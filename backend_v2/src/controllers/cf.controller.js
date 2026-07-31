import { api_error } from "../utils/api_error.js";
import { async_handler } from "../utils/async_handler.js";
import { api_response } from "../utils/api_response.js";
import { Submission } from "../models/submissions.model.js";
import { Handle_sync } from "../models/last_sync.model.js";
import { User } from "../models/user.model.js";
import { Problem_set } from "../models/problem_set.model.js";

// functions for profile's page
const user_rating = async(cf_handle) => {

  if(!cf_handle){
    throw new api_error(400, "Please enter a codeforces handle");
  }

  try {
    const cf_response = await fetch(`https://codeforces.com/api/user.info?handles=${cf_handle}`);
    if (!cf_response.ok) {
      throw new api_error(503, "Codeforces API is currently unavailable or unreachable.");
    }
    const data = await cf_response.json();
  
    if (data.status !== "OK") {
      const is_bad_handle = data.comment?.toLowerCase().includes("not found");
      throw new api_error(
        is_bad_handle ? 400 : 503,
        data.comment || "Failed to fetch user info from Codeforces API."
      );
    }

    const user_info = data.result[0];
    const user_max_rating = user_info.maxRating || 0;
    const user_current_rating = user_info.rating;

    const rating = {
      user_max_rating, user_current_rating
    }
    return rating;

  } catch (error) {
    console.log("Failed to fetch data from Codeforces API, (cf.controller.js, current_rating())");
    throw new api_error(500, error?.message || "Failed to fetch data from Codeforces API, (cf.controller.js, current_rating())")
  }
};

const user_submissions = async (t_handle) => {
  const target_handle = t_handle.toLowerCase().trim();
  if (!target_handle) {
    throw new api_error(400, "Target Codeforces handle is required.");
  }

  try {
    const cooldown_time = 5 * 60 * 1000;
    const current_time = new Date();

    // 1. Cooldown Check
    const last_sync = await Handle_sync.findOne({ cf_handle: target_handle });
    
    if (last_sync && (current_time - new Date(last_sync.last_synced)) < cooldown_time) {
      const existing_submissions = await Submission.find({ cf_handle: target_handle }).sort({ submission_time: -1 });
      return new api_response(
        200, 
        existing_submissions.length, 
        "Submissions are already up to date (served from cache)."
      );
    }

    // 2. Fetch Codeforces Submissions
    const submission_api = `https://codeforces.com/api/user.status?handle=${target_handle}`;
    const submission_api_response = await fetch(submission_api);
    if (!submission_api_response.ok) {
      throw new api_error(503, "Codeforces API is currently unavailable or unreachable.");
    }
    const submissions = await submission_api_response.json();

    if (submissions.status !== "OK") {
      const isBadHandle = submissions.comment?.toLowerCase().includes("not found");
      throw new api_error(
        isBadHandle ? 400 : 503,
        submissions.comment || "Codeforces service is currently unavailable."
      );
    }

    const matching_user = await User.findOne({ cf_handle: target_handle });
    const internal_user_id = matching_user ? matching_user._id : null;

    // 3. Track First Accepted Solves
    const existing_ac_submissions = await Submission.find(
      { cf_handle: target_handle, verdict: "OK", is_first_ac: true },
      { problem_id: 1 }
    );
    
    const solved_problem_ids = new Set(
      existing_ac_submissions.map((sub) => sub.problem_id).filter(Boolean)
    );

    // Process from oldest to newest to catch earliest AC
    const raw_results = [...submissions.result].reverse();

    const submission_ops = raw_results.map((sub) => {
      const contestId = sub.contestId || sub.problem?.contestId;
      const problemIndex = sub.problem?.index;
      const problem_id = (contestId && problemIndex) ? `${contestId}_${problemIndex}` : null;

      let is_first_ac = false;
      if (sub.verdict === "OK" && problem_id) {
        if (!solved_problem_ids.has(problem_id)) {
          is_first_ac = true;
          solved_problem_ids.add(problem_id);
        }
      }

      const doc = {
        user_id: internal_user_id,
        cf_handle: target_handle,
        cf_submission_id: sub.id,
        submission_time: new Date(sub.creationTimeSeconds * 1000),
        language: sub.programmingLanguage,
        verdict: sub.verdict,
        passed_test_count: sub.passedTestCount,
        time_consumed_milli_sec: sub.timeConsumedMillis,
        memory_consumed_bytes: sub.memoryConsumedBytes,
        problem_id: problem_id,
        problem_rating: sub.problem?.rating || 0,
        tags: sub.problem?.tags || [],
        source_code_link: contestId
          ? `https://codeforces.com/contest/${contestId}/submission/${sub.id}`
          : `https://codeforces.com/submission/${sub.id}`
      };

      return {
        updateOne: {
          filter: { cf_submission_id: sub.id },
          update: {
            $set: doc, // Always update metadata
            $setOnInsert: { is_first_ac: is_first_ac } // ✨ ONLY set is_first_ac on initial document creation!
          },
          upsert: true
        }
      };
    });

    // 4. Bulk Write Operations
    if (submission_ops.length > 0) {
      await Submission.bulkWrite(submission_ops);
    }

    // 5. Update Sync Guard
    await Handle_sync.findOneAndUpdate(
      { cf_handle: target_handle },
      { $set: { last_synced: current_time } },
      { upsert: true, returnDocument: 'after' }
    );

    const synced_submissions = await Submission.find({ cf_handle: target_handle }).sort({ submission_time: -1 });

    return new api_response(
      200, 
      synced_submissions.length, 
      `${submission_ops.length} submissions successfully synced.`
    );

  } catch (error) {
    if (error instanceof api_error) throw error;
    throw new api_error(
      error.statusCode || 500, 
      error?.message || "Something went wrong in user_submissions sync."
    );
  }
};

const acceptance_rate = async (t_handle, tags) => {
  const target_handle = t_handle.toLowerCase().trim();
  if (!target_handle) {
    throw new api_error(400, "Please enter a valid Codeforces handle.");
  }

  try {
    let match_stage = { cf_handle: target_handle };
    if (tags) {
      const tag_list = Array.isArray(tags) ? tags : [tags];
      if (tag_list.length > 0) {
        match_stage.tags = { $in: tag_list };
      }
    }
    const aggregation_pipeline = [
      { $match: match_stage },
      {
        $group: {
          _id: "$problem_rating",
          total_submissions: { $sum: 1 },
          accepted_submissions: {
            $sum: { $cond: [{ $eq: ["$verdict", "OK"] }, 1, 0] },
          },
        },
      },
      { $sort: { _id: 1 } },
    ];

    const raw_stats = await Submission.aggregate(aggregation_pipeline);
    const stats_by_rating = {};
    
    raw_stats.forEach((item) => {
      const rating_key = item._id ? item._id.toString() : "unrated";
      const total = item.total_submissions;
      const accepted = item.accepted_submissions;

      const acc_rate = total > 0 ? ((accepted / total) * 100).toFixed(2) : "0.00";

      stats_by_rating[rating_key] = {
        total,
        accepted,
        acceptance_rate: parseFloat(acc_rate),
      };
    });

    return {
      cf_handle: target_handle,
      stats_by_rating,
    };

  } catch (error) {
    if (error instanceof api_error) throw error;
    console.error("Error in acceptance_rate():", error);
    throw new api_error(
      500,
      "There was an error generating the acceptance rate graph."
    );
  }
};

const get_user_heatmap_data = async (t_handle) => {
  const target_handle = t_handle?.toLowerCase().trim();
  if (!target_handle) {
    throw new api_error(400, "Please enter a valid cf_handle");
  }
  
  try {
    
    const aggregation_pipeline = [
      {
        $match: {
          cf_handle: target_handle,
          submission_time: {
            $gte: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000)
          }
        }
      },
      {
        $project: {
          date: {
            $dateToString: {
              format: "%Y-%m-%d",
              date: "$submission_time"
            }
          },
          problem_id: "$problem_id",
          cf_submission_id: "$cf_submission_id",
          problem_rating: "$problem_rating",
          language: "$language",
          verdict: "$verdict",
          passed_test_count: "$passed_test_count",
          time_consumed_milli_sec: "$time_consumed_milli_sec",
          memory_consumed_bytes: "$memory_consumed_bytes",
          source_code_link: "$source_code_link",
          submission_time: "$submission_time",
          is_first_ac: "$is_first_ac",
          is_new_solve: {
            $cond: [{ $eq: ["$is_first_ac", true] }, 1, 0]
          },
          ac_rating: {
            $cond: [{ $eq: ["$verdict", "OK"] }, "$problem_rating", 0]
          },
          problem_link: {
            $cond: [
              {
                $and: [
                  { $ne: [{ $type: "$contest_id" }, "missing"] },
                  { $ne: ["$contest_id", null] },
                  { $ne: [{ $type: "$problem_index" }, "missing"] },
                  { $ne: ["$problem_index", null] }
                ]
              },
              {
                $concat: [
                  "https://codeforces.com/problemset/problem/",
                  { $toString: "$contest_id" },
                  "/",
                  "$problem_index"
                ]
              },
              null
            ]
          }
        }
      },
      {
        $group: {
          _id: "$date",
          date: { $first: "$date" },
          total_submissions: { $sum: 1 },
          newly_solved_count: { $sum: "$is_new_solve" },
          max_rating_solved: { $max: "$ac_rating" },
          has_activity: { $first: { $literal: true } }, // ✅ Fixed line
          submissions: {
            $push: {
              problem_id: "$problem_id",
              cf_submission_id: "$cf_submission_id",
              problem_rating: "$problem_rating",
              verdict: "$verdict",
              passed_test_count: "$passed_test_count",
              time_consumed_milli_sec: "$time_consumed_milli_sec",
              memory_consumed_bytes: "$memory_consumed_bytes",
              language: "$language",
              submission_time: "$submission_time",
              source_code_link: "$source_code_link",
              problem_link: "$problem_link"
            }
          }
        }
      },
      { $sort: { _id: 1 } }
    ];

    
    const heatmap = await Submission.aggregate(aggregation_pipeline);
    // console.log( "target_handle hoilo: ",target_handle);

    return heatmap;

  } catch (error) {
    if (error instanceof api_error) throw error;
    console.error("Error in get_user_heatmap_data():", error);
    throw new api_error(
      500,
      "There was some error while loading the heatmap. (cf.controller.js, get_user_heatmap_data())"
    );
  }
};

// page function
const cf_profile_page = async_handler(async(req, res) => {

  const {curr_cf_handle} = req.query || req.body;
  if(!curr_cf_handle){
    throw new api_error(400, `Please enter a valid cf_handle for profile.`)
  }
  // logged in user
  await user_submissions(curr_cf_handle);
  const {user_current_rating: current_rating,user_max_rating: max_rating} = await user_rating(curr_cf_handle)
  
  if(req.user) {
    // logged in user 
    // currently on his own profile
    const user = req.user || {};

    if(user && user.cf_handle === curr_cf_handle){
      // on his own profile
      const {
        username,
        cf_handle: user_cf_handle,
        friends,
        profile_pic,
      } = req.user || {};

      const heatmap_data = await get_user_heatmap_data(curr_cf_handle);
      const {tags} = req.body || req.query;
      const tags_list = tags?.split(',').map((t) => t.toLowerCase().trim());

      const acceptance_rate_data = await acceptance_rate(curr_cf_handle, tags_list);

      const send_obj = {
        username,
        curr_cf_handle,
        user_cf_handle,
        current_rating,
        max_rating,
        friends,
        profile_pic,
        tags_list,
        acceptance_rate_data,
        heatmap_data
      }

      return res
      .status(200)
      .json(
        new api_response(200, send_obj, `Profile details successfully retrieved.`)
      )

    } else{ // currently on another cf_profile
      const {
        username,
        cf_handle: user_cf_handle
      } = req.user || {};

      const heatmap_data = await get_user_heatmap_data(curr_cf_handle);
      const tags = req.body;
      const tags_list = tags?.split(',').map((t) => t.toLowerCase().trim());

      const acceptance_rate_data = await acceptance_rate(curr_cf_handle, tags_list);

      const send_obj = {
        username,
        curr_cf_handle,
        user_cf_handle,
        tags_list,
        acceptance_rate_data,
        heatmap_data,
        current_rating,
        max_rating
      }

      return res
      .status(200)
      .json(
        new api_response(200, send_obj, `Profile details successfully retrieved.`)
      )
    }
    
  }

  // guest user
  const heatmap_data = await get_user_heatmap_data(curr_cf_handle);
  const tags = req.body;
  const tags_list = tags?.split(',').map((t) => t.toLowerCase().trim());

  const acceptance_rate_data = await acceptance_rate(curr_cf_handle, tags_list);

  const send_obj = {
    curr_cf_handle,
    tags_list,
    acceptance_rate_data,
    heatmap_data,
    current_rating,
    max_rating
  }

  return res
  .status(200)
  .json(
    new api_response(200, send_obj, `Profile details successfully retrieved.`)
  )
})


// functions for problem's page
const problem_set_codeforces_call = async(req, res) => {
  const cf_response = await fetch("https://codeforces.com/api/problemset.problems")
  const fetched_problems = await cf_response.json()

  try {
    if(fetched_problems.status !== "OK"){
      throw new api_error(400, "Error in calling codeforces problemset api. (cf.controller.js, problem_set())")
    }

    const stats_map = new Map(
      fetched_problems.result.problemStatistics.map((stat) => [
        `${stat.contestId}_${stat.index}`,
        stat.solvedCount
      ])
    );

    const all_problems = fetched_problems.result.problems.map((item) => {
      const prob_id = item.contestId && item.index ? `${item.contestId}_${item.index}` : null;

      return {
        problem_id: prob_id,
        contest_id: item.contestId || null,
        problem_index: item.index || null,
        problem_name: item.name || null,
        problem_rating: item.rating || null,
        problem_tags: item.tags || [],
        solved_count: prob_id ? (stats_map.get(prob_id) || 0) : 0,
        problem_link: prob_id 
          ? `https://codeforces.com/problemset/problem/${item.contestId}/${item.index}` 
          : null
      };
    });

    
    const bulkOps = all_problems
      .filter((prob) => prob.problem_id !== null)
      .map((prob) => ({
        updateOne: {
          filter: { problem_id: prob.problem_id }, 
          update: { $set: prob },
          upsert: true
        }
      }));

    if (bulkOps.length > 0) {
      const result = await Problem_set.bulkWrite(bulkOps);
      console.log(`Problemset synced successfully! Modified: ${result.modifiedCount}, Inserted: ${result.upsertedCount}`);
    }
    
    // console.log("hello");
    return res
    .status(200)
    .json(
      new api_response(
        200,
        {},
        `${all_problems.length} Problems are successfully fetched.`
      )
    ) 

  } catch (error) {
    if (error instanceof api_error) throw error;
    console.error("Error in problem_set():", error);
    throw new api_error(
      500,
      "There was some error while loading the problem_set. (cf.controller.js, problem_set_codeforces_call())"
    );
  }
}

const get_problemset = async(obj) => {
  try {
    const {
      curr_cf_handle,
      min_rating,
      max_rating,
      tags_list,
      tag_mode = "OR",
      comparison_list,
      hide_solved = "false",
      rating_sort,
      count_sort,
      page = 1,
      limit = 50,
    } = obj;

    const page_num = Math.max(1, parseInt(page, 10) || 1);
    const limit_num = Math.min(Math.max(1, parseInt(limit, 10) || 50), 100);
    const skip = (page_num - 1) * limit_num;

    let friends_solved_problem_ids = [];

    if(comparison_list?.length){
      await Promise.allSettled(
        comparison_list.map((handle) => user_submissions(handle))
      );

      const friends_submissions = await Submission.find({
        cf_handle: {$in: comparison_list},
        verdict: "OK",
      }).select("problem_id");

      friends_solved_problem_ids = [
        ...new Set(
          friends_submissions
            .map((sub) => String(sub.problem_id).trim())
            .filter(Boolean)
        )
      ];

      if (friends_solved_problem_ids.length === 0) {
        return {
          problems: [],
          page: page_num,
          total_pages: 0,
          total_problems: 0,
          comparison_count: comparison_list.length,
        };
      }
    }

    const query = {}

    if(min_rating || max_rating){
      const parsed_min = parseInt(min_rating, 10);
      const parsed_max = parseInt(max_rating, 10);
      const rating_query = {};

      if (!isNaN(parsed_min)) rating_query.$gte = parsed_min;
      if (!isNaN(parsed_max)) rating_query.$lte = parsed_max;

      if (Object.keys(rating_query).length > 0) {
        query.problem_rating = rating_query;
      }
    }

    if (tags_list && tags_list.length>0) {
      if (tag_mode.toUpperCase() === "AND") {
        query.problem_tags = { $all: tags_list };
      } else {
        query.problem_tags = { $in: tags_list };
      }
    }

    if(comparison_list?.length){
      query.problem_id = {$in: friends_solved_problem_ids };
    }

    let user_solved_set = new Set();
    if(curr_cf_handle){
      await user_submissions(curr_cf_handle);
      const user_solved_submissions = await Submission.find({
        cf_handle: curr_cf_handle,
        verdict: "OK",
      }).select("problem_id");

      user_solved_set = new Set(
        user_solved_submissions
          .map((sub) => String(sub.problem_id).trim())
          .filter(Boolean)
      );
    }

    if (user_solved_set.size > 0) {
      if (hide_solved === "true") {
        if (query.problem_id?.$in) {
          const filtered_ids = query.problem_id.$in.filter(
            (id) => !user_solved_set.has(String(id).trim())
          );

          // Short-circuit early if all filtered IDs were removed
          if (filtered_ids.length === 0) {
            return {
              problems: [],
              page: page_num,
              total_pages: 0,
              total_problems: 0,
              comparison_count: comparison_list?.length || 0,
            };
          }
          query.problem_id.$in = filtered_ids;
        } else {
          query.problem_id = { $nin: Array.from(user_solved_set) };
        }
      }
    }

    let sort_options = {};
    if (rating_sort && count_sort) {
      sort_options.problem_rating = rating_sort.toLowerCase() === "asc" ? 1 : -1;
      sort_options.solved_count = count_sort.toLowerCase() === "asc" ? 1 : -1;
    } else if (rating_sort) {
      sort_options.problem_rating = rating_sort.toLowerCase() === "asc" ? 1 : -1;
    } else if (count_sort) {
      sort_options.solved_count = count_sort.toLowerCase() === "asc" ? 1 : -1;
    } else {
      sort_options = { contest_id: -1, problem_index: 1 };
    }

    if (!sort_options.problem_id && !sort_options.contest_id) {
      sort_options.problem_id = 1;
    }

    const [raw_problems, total_problems] = await Promise.all([
      Problem_set.find(query).sort(sort_options).skip(skip).limit(limit_num).lean(),
      Problem_set.countDocuments(query),
    ]);

    const problems = raw_problems.map((problem) => {
      const p_id = String(problem.problem_id).trim();
      return {
        ...problem,
        is_solved: user_solved_set.has(p_id),
      };
    });

    const total_pages = Math.ceil(total_problems / limit_num);

    const filtered_problem_set = {
      problems, 
      comparison_count: comparison_list.length || 0
    }

    return filtered_problem_set;

  } catch (error) {
    if(error instanceof api_error) throw error;
    throw new api_error(
      error.statusCode || 500,
      error?.message || "Failed to fetch problem set. (cf.controller.js, get_problemset())"
    )
  }
}


const problem_page = async_handler(async(req, res) => {
  // information getting form user just visiting the page (for guest user they will will be empty/undefined/null)
  // they might not be useful. for now saving them
  const {
    username,
    cf_handle: user_cf_handle,
    friend_list
  } = req.user || {};
  // information getting from user's filtering request
  const filterParams = { ...req.query, ...req.body };
  const {
    curr_cf_handle,
    min_rating,
    max_rating,
    tags,
    tag_mode = "OR",
    others_handle,
    hide_solved = "false",
    rating_sort,
    count_sort,
    page = 1,
    limit = 50,
  } = filterParams;

  // lets make some clean data then pass on to the function
  const tags_list = tags ? tags.split(",").map((t) => t.trim()).filter(Boolean) : [];
  const comparison_list = others_handle
    ? others_handle.split(",").map((t) => t.trim()).filter(Boolean)
    : [];
  
  const send_obj = {
    curr_cf_handle,
    min_rating,
    max_rating,
    tags_list,
    tag_mode,
    comparison_list,
    hide_solved,
    rating_sort,
    count_sort,
    page,
    limit,
  }

  const problem_list = await get_problemset(send_obj)

  return res
  .status(200)
  .json(
    new api_response(
      200,
      {
        username,
        user_cf_handle,
        friend_list,
        curr_cf_handle,
        min_rating,
        max_rating,
        tags_list,
        tag_mode,
        comparison_list,
        hide_solved,
        rating_sort,
        count_sort,
        page,
        limit,
        problem_list
      },
      `Problem filtered set successfully fetched`
    )
  )

})


export {
  problem_page,
  problem_set_codeforces_call,
  cf_profile_page
}