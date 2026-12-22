import React from 'react';

const Skills = () => {
  const skillsList = ['React', 'TypeScript', 'Node.js', 'Tailwind CSS', 'SQL'];

  return (
    <div className="flex flex-row flex-wrap gap-2 sm:gap-3 mt-3 sm:mt-4 justify-center lg:justify-start w-full">
      {skillsList.map((skill) => (
        <span
          key={skill}
          className="px-3 py-1 sm:px-4 sm:py-2 text-xs sm:text-sm md:text-base text-white border rounded-full border-white/20 bg-white/10 backdrop-blur-sm select-none"
        >
          {skill}
        </span>
      ))}
    </div>
  );
};

export default Skills;
